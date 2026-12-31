import { initMelodyExperience } from './melody-runtime.js';
import { BLURRY_COPY, BLURRY_COMMON_COPY, BLURRY_MEMOIRS } from './data/blurry-memoirs.js';

initMelodyExperience({
  copy: BLURRY_COPY,
  commonCopy: BLURRY_COMMON_COPY,
  records: BLURRY_MEMOIRS,
  cardStamp: '21世纪浪漫主义者',
}).catch(window.cinemaBoot.fail);
