/** Shared bootstrap for every entry page (site, Mages, styleguide). */
import '@fontsource/montserrat/300.css';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/jetbrains-mono/400.css';
import './styles/tokens.css';
import './theme/index';
import { applyTheme } from './lib/theme';

applyTheme();
