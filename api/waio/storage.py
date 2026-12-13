"""Serverless-safe storage and archive helpers.

Stores UI-uploaded binary files (up to WAIO_MAX_UPLOAD_MB, default 4 MB for Vercel's
4.5 MB serverless request limit) as 1 MB chunks in MongoDB (`resource_chunks`), so
uploads work identically on Vercel, local dev, and mongomock-motor tests.

Also provides safe in-memory ZIP and TAR readers with path-traversal, symlink, and
decompression-bomb protection for problem ZIP uploads and GitHub tarball sync.
"""
import io
import os
import posixpath
import tarfile
import zipfile
from collections.abc import AsyncIterator

CHUNK_BYTES = 1024 * 1024  # 1 MiB per chunk
MAX_ARCHIVE_FILES = 500
MAX_ARCHIVE_UNCOMPRESSED = 25 * 1024 * 1024  # 25 MiB total uncompressed

ALLOWED_EXTENSIONS = {
    ".pdf", ".ppt", ".pptx", ".doc", ".docx", ".ipynb",
    ".md", ".txt", ".csv", ".json", ".zip",
    ".png", ".jpg", ".jpeg", ".svg",
}

MIME_BY_EXT = {
    ".pdf": "application/pdf",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ipynb": "application/x-ipynb+json",
    ".md": "text/markdown; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
    ".json": "application/json",
    ".zip": "application/zip",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
}


class StorageError(ValueError):
    """Raised when an upload or archive fails safety validation."""


def max_upload_bytes() -> int:
    mb = float(os.getenv("WAIO_MAX_UPLOAD_MB", "4"))
    return max(1024, int(mb * 1024 * 1024))


def validate_filename(filename: str) -> tuple[str, str]:
    """Returns (safe_basename, lowercase_ext) or raises StorageError."""
    base = posixpath.basename((filename or "").replace("\\", "/")).strip()
    if not base or base in {".", ".."} or "\x00" in base:
        raise StorageError("Invalid filename.")
    _, ext = posixpath.splitext(base)
    ext = ext.lower()
    if ext not in ALLOWED_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_EXTENSIONS))
        raise StorageError(f"Unsupported file type '{ext or '(none)'}'. Allowed: {allowed}")
    return base, ext


def mime_for(ext: str) -> str:
    return MIME_BY_EXT.get(ext.lower(), "application/octet-stream")


def _clean_member_path(name: str) -> str | None:
    """Normalizes an archive member path and rejects absolute paths or '..' traversal."""
    raw = name.replace("\\", "/")
    if raw.startswith("/") or "\x00" in raw:
        raise StorageError(f"Unsafe archive path: {name}")
    parts = [p for p in raw.split("/") if p and p != "."]
    if not parts:
        return None
    if any(p == ".." for p in parts):
        raise StorageError(f"Path traversal in archive: {name}")
    return "/".join(parts)


def read_zip_safe(raw: bytes, max_bytes: int = MAX_ARCHIVE_UNCOMPRESSED) -> dict[str, bytes]:
    """Extracts a ZIP archive into {normalized_rel_path: bytes} with strict safety checks."""
    out: dict[str, bytes] = {}
    total = 0
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except zipfile.BadZipFile as e:
        raise StorageError("Invalid ZIP archive.") from e
    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_ARCHIVE_FILES:
            raise StorageError(f"Archive has too many entries (max {MAX_ARCHIVE_FILES}).")
        for info in infos:
            if info.is_dir():
                continue
            # Reject symlinks (Unix mode 0120000 in external_attr upper 16 bits).
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise StorageError(f"Symlinks are not allowed in archive: {info.filename}")
            rel = _clean_member_path(info.filename)
            if not rel:
                continue
            total += info.file_size
            if total > max_bytes:
                raise StorageError("Archive exceeds maximum uncompressed size.")
            data = zf.read(info)
            if len(data) > max_bytes:
                raise StorageError("Archive entry exceeds maximum size.")
            out[rel] = data
    return out


def read_tar_safe(raw: bytes, strip_top_dir: bool = True, max_bytes: int = MAX_ARCHIVE_UNCOMPRESSED) -> dict[str, bytes]:
    """Extracts a .tar / .tar.gz archive (e.g. GitHub tarball) into {rel_path: bytes}."""
    out: dict[str, bytes] = {}
    total = 0
    count = 0
    try:
        tf = tarfile.open(fileobj=io.BytesIO(raw), mode="r:*")
    except tarfile.TarError as e:
        raise StorageError("Invalid TAR archive.") from e
    with tf:
        for member in tf.getmembers():
            count += 1
            if count > MAX_ARCHIVE_FILES * 4:
                raise StorageError("TAR archive has too many entries.")
            if member.isdir() or member.isdev():
                continue
            if member.issym() or member.islnk():
                continue  # skip symlinks safely instead of following them
            if not member.isfile():
                continue
            rel = _clean_member_path(member.name)
            if not rel:
                continue
            if strip_top_dir:
                if "/" not in rel:
                    continue
                rel = rel.split("/", 1)[1]
                if not rel:
                    continue
            total += member.size
            if total > max_bytes:
                raise StorageError("TAR archive exceeds maximum uncompressed size.")
            f = tf.extractfile(member)
            if f is not None:
                out[rel] = f.read()
    return out


async def save_chunks(db, file_id: str, data: bytes) -> int:
    """Stores bytes as 1 MiB chunks in `resource_chunks`. Returns byte length."""
    col = db["resource_chunks"]
    await col.delete_many({"file_id": file_id})
    for idx, off in enumerate(range(0, max(len(data), 1), CHUNK_BYTES)):
        chunk = data[off:off + CHUNK_BYTES]
        await col.insert_one({"file_id": file_id, "index": idx, "data": chunk})
    return len(data)


async def iter_chunks(db, file_id: str) -> AsyncIterator[bytes]:
    """Yields stored binary chunks in order."""
    docs = [d async for d in db["resource_chunks"].find({"file_id": file_id})]
    docs.sort(key=lambda d: d["index"])
    for d in docs:
        yield bytes(d["data"])


async def delete_chunks(db, file_id: str) -> None:
    await db["resource_chunks"].delete_many({"file_id": file_id})
