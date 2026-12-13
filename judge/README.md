# Judge0 for Mages (practice problems)

Mages grades C++ and Python submissions with a self-hosted [Judge0 CE](https://github.com/judge0/judge0) 1.13.1.
Vercel cannot run sandboxes, so Judge0 runs on its own small VM.

## Server
- 2 vCPU / 4 GB RAM is enough to start. Add workers (or VMs) when many students submit at once.
- **Linux with cgroup v1.** Judge0 1.13 does not run on cgroup v2, which is the default on Ubuntu 22.04+ and Debian 12+.
  Either use Ubuntu 20.04, or switch the host to cgroup v1: add `systemd.unified_cgroup_hierarchy=0` to
  `GRUB_CMDLINE_LINUX` in `/etc/default/grub`, run `sudo update-grub` and reboot.
- Docker and Docker Compose.
- A DNS record `judge.wafricanio.org` → the VM's IP. Open ports 80 and 443 only.

## Start
```bash
cp judge0.conf.example judge0.conf      # then replace every CHANGE_ME
docker compose up -d db redis
sleep 10
docker compose up -d
curl -H "X-Auth-Token: <AUTHN_TOKEN>" https://judge.wafricanio.org/languages | head
```
Language ids must match the API defaults: **54** = C++ (GCC 9.2.0), **71** = Python 3.8.1.
If yours differ, set `JUDGE0_LANG_CPP` / `JUDGE0_LANG_PYTHON` in Vercel.

## Connect Mages (Vercel → Settings → Environment Variables)
| Variable | Value |
|---|---|
| `JUDGE0_URL` | `https://judge.wafricanio.org` |
| `JUDGE0_AUTH_TOKEN` | the `AUTHN_TOKEN` from `judge0.conf` |
| `JUDGE_PY_TIME_FACTOR` | optional, default `2.0` (Python gets twice the C++ time limit) |

Without `JUDGE0_URL`, problems can be read but submitting returns "The judge is not available right now".

## Alternative: hosted Judge0
To try things before running a server, Judge0 is also sold as a hosted API on RapidAPI:
set `JUDGE0_URL` to its URL and `JUDGE0_RAPIDAPI_KEY` to your key.
