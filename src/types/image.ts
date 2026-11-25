/**
 * Image data structure returned from anime image APIs
 */
export interface AnimeImage {
  url: string;
  /** Provider that returned this image. Used for transparent preference learning. */
  source?: ImageSource;
  /**
   * Optional URL routed through a CORS proxy.
   * Used as a fallback only when the direct URL fails.
   */
  proxiedUrl?: string;
  animeName?: string;
  artistName?: string;
  artistHref?: string;
  sourceUrl?: string;
  dimensions?: ImageDimensions;
  /** IndexedDB-backed local image. Its blob URL is valid only for this tab. */
  isLocal?: boolean;
  localImageId?: string;
}

export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * Supported anime image API sources
 */
export type ImageSource =
  | "nekos_best"
  | "waifu_pics"
  | "nekosia"
  | "waifu_im"
  | "nekos_moe"
  | "danbooru" // donmai.us
  | "pic_re"
  | "nekosapi"
  | "wallhaven"
  | "konachan" // konachan.net, the SFW mirror
  | "yandere" // yande.re
  | "moemoe" // wallpapers bundled with the app
  | "user_uploads"
  | "local_folder" // a folder picked with the File System Access API
  | "random"
  | "fallback";

/**
 * All selectable sources in UI (excluding 'random' and 'fallback')
 */
export const ALL_IMAGE_SOURCES: ImageSource[] = [
  "nekos_best",
  "waifu_pics",
  "nekosia",
  "waifu_im",
  "nekos_moe",
  "danbooru",
  "pic_re",
  "nekosapi",
  "wallhaven",
  "konachan",
  "yandere",
  "moemoe",
  "user_uploads",
  "local_folder",
];

/**
 * Available image categories for nekos.best
 */
export type NekosBestCategory =
  | "neko"
  | "waifu"
  | "kitsune"
  | "husbando"
  | "shinobu"
  | "megumin"
  | "bully"
  | "cuddle"
  | "cry"
  | "hug"
  | "awoo"
  | "kiss"
  | "lick"
  | "pat"
  | "smug"
  | "bonk"
  | "yeet"
  | "blush"
  | "smile"
  | "wave"
  | "highfive"
  | "handhold"
  | "nom"
  | "bite"
  | "glomp"
  | "slap"
  | "kill"
  | "kick"
  | "happy"
  | "wink"
  | "poke"
  | "dance"
  | "cringe";

/**
 * Available categories for waifu.pics
 */
export type WaifuPicsCategory =
  | "waifu"
  | "neko"
  | "shinobu"
  | "megumin"
  | "bully"
  | "cuddle"
  | "cry"
  | "hug"
  | "awoo"
  | "kiss"
  | "lick"
  | "pat"
  | "smug"
  | "bonk"
  | "yeet"
  | "blush"
  | "smile"
  | "wave"
  | "highfive"
  | "handhold"
  | "nom"
  | "bite"
  | "glomp"
  | "slap"
  | "kill"
  | "kick"
  | "happy"
  | "wink"
  | "poke"
  | "dance"
  | "cringe";
