import { h } from './Cards.ts';

/** Small pieces of paper-card markup the menus and the mission cards share. */
export const sheet = (cls: string) => h('div', { class: `sheet ${cls}` });
export const heading = (dev: string, latin: string) => h('h2', {}, h('span', { class: 'dev', lang: 'ne', text: dev }), h('span', { class: 'latin', text: latin }));
export const cap = (text: string) => h('kbd', { class: 'key', text });
