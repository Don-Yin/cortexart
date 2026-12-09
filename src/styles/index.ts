// All of cortexart's own brain styles by theme, in the order the demo page and the gallery show them
// (vite.config.mjs can build one theme file alone, as CORTEXART_STYLES).
import type { ArtStyle } from '@molart/art/types';
import { STYLES as craft } from './craft';
import { STYLES as digital } from './digital';
import { STYLES as drawing } from './drawing';
import { STYLES as history } from './history';
import { STYLES as imaging } from './imaging';
import { STYLES as kitchen } from './kitchen';
import { STYLES as lab } from './lab';
import { STYLES as light } from './light';
import { STYLES as maps } from './maps';
import { STYLES as materials } from './materials';
import { STYLES as metal } from './metal';
import { STYLES as painting } from './painting';
import { STYLES as prints } from './prints';
import { STYLES as sculpture } from './sculpture';
import { STYLES as stains } from './stains';

export const THEMES: [string, ArtStyle[]][] = [
  ['prints', [...drawing, ...prints]], ['painting', painting], ['history', history],
  ['materials', materials], ['sculpture', sculpture], ['metal', metal], ['light', light], ['craft', craft], ['kitchen', kitchen],
  ['stains', stains], ['lab', lab], ['imaging', imaging], ['maps', maps], ['digital', digital],
];
export const STYLES: ArtStyle[] = THEMES.flatMap(([, s]) => s);
