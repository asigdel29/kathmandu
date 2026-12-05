/// <reference types="vite/client" />
interface ImportMetaEnv { readonly VITE_WORLD_BASE_URL?: string }
/** The landmark catalogue cut down to what the HUD's place names read (build/heroPlaces.ts). */
declare module 'virtual:hero-places' { const places: { slug: string; name: string; nameNe?: string; lat: number; lon: number; tour?: false }[]; export default places }
