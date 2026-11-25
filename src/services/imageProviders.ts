import type {
  AnimeImage,
  ImageDimensions,
  ImageSource,
} from "../types/image.ts";
import type { ImageApiConfig, ImageAspectRequest } from "./imageApiTypes.ts";
import {
  buildDanbooruAspectTags,
  buildDanbooruRatingTags,
  buildWaifuImSearchUrl,
  buildWallhavenSearchUrl,
} from "./imageAspect.ts";
import {
  buildDataError,
  buildResponseError,
  getCorsProxyUrl,
  getProxiedImageUrl,
  withCacheBust,
} from "./imageApiUtils.ts";
import { fetchRandomUserImage } from "./userImageStore.ts";
import {
  pickBuiltinWallpaper,
  type WallpaperContext,
} from "./builtinWallpapers.ts";
import { fetchFromLocalFolder } from "./localFolderSource.ts";
import { fetchFromMoebooru } from "./moebooruProviders.ts";
import { formatDanbooruTag } from "./danbooruTags.ts";
import { isSafeHttpsUrl, isSafeImageUrl } from "../utils/safeUrl.ts";

/**
 * Response structure from nekos.best API
 */
interface NekosBestResponse {
  results: Array<{
    url: string;
    anime_name?: string;
    artist_name?: string;
    artist_href?: string;
    source_url?: string;
    dimensions?: ImageDimensions;
  }>;
}

/**
 * Response structure from waifu.pics API
 */
interface WaifuPicsResponse {
  url: string;
}

interface NekosiaResponse {
  image?: {
    original?: {
      url?: string;
    };
  };
}

interface WaifuImResponse {
  images?: WaifuImImage[];
  items?: WaifuImImage[];
}

interface WaifuImArtist {
  name?: string | null;
  pixiv?: string | null;
  twitter?: string | null;
  deviantArt?: string | null;
}

interface WaifuImImage {
  url?: string;
  width?: number;
  height?: number;
  artist?: WaifuImArtist;
  artists?: WaifuImArtist[];
  source?: string | null;
}

/**
 * Response structure from nekos.moe random API
 */
interface NekosMoeRandomResponse {
  images: Array<{
    id: string;
    nsfw?: boolean;
    artist?: string;
    approver?: { username?: string };
    uploader?: { username?: string };
  }>;
}

interface WallhavenResponse {
  data?: Array<{
    path?: string;
    url?: string;
    resolution?: string;
    dimension_x?: number;
    dimension_y?: number;
    uploader?: { username?: string };
  }>;
}

/** Danbooru (donmai.us) post structure (partial) */
interface DanbooruPost {
  file_url?: string;
  large_file_url?: string;
  preview_file_url?: string;
  tag_string_artist?: string;
  tag_string_copyright?: string;
  tag_string_character?: string;
  source?: string;
  rating?: string; // 'g' general, 's' sensitive, 'q' questionable, 'e' explicit
  image_width?: number;
  image_height?: number;
}

/**
 * Fetches a random anime image from nekos.best API
 * Note: Nekos.best is SFW only, NSFW parameter is ignored
 */
async function fetchFromNekosBest(signal?: AbortSignal): Promise<AnimeImage> {
  // Nekos.best is SFW only, so we use waifu category
  const category = "waifu";
  const url = `https://nekos.best/api/v2/${category}?amount=1`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  if (!response.ok) {
    throw await buildResponseError("nekos.best", url, response);
  }

  let data: NekosBestResponse;
  try {
    data = await response.json();
  } catch (error) {
    throw buildDataError("nekos.best", url, "Failed to parse JSON response", {
      cause: error,
    });
  }

  if (!data.results || data.results.length === 0) {
    throw buildDataError(
      "nekos.best",
      url,
      "No images returned from nekos.best API",
      { data },
    );
  }

  const [result] = data.results;

  const directUrl = result.url;

  return {
    url: directUrl,
    proxiedUrl: getProxiedImageUrl(directUrl),
    animeName: result.anime_name,
    artistName: result.artist_name,
    artistHref: result.artist_href,
    sourceUrl: result.source_url,
    dimensions: result.dimensions,
  };
}

/**
 * Fetches a random anime image from waifu.pics API
 */
async function fetchFromWaifuPics(
  allowNsfw = false,
  signal?: AbortSignal,
): Promise<AnimeImage> {
  // waifu.pics has no mixed endpoint: `nsfw` returns *only* explicit images.
  // "Allow" therefore means a coin flip between the two, not NSFW-only.
  const sfwOrNsfw = allowNsfw && Math.random() < 0.5 ? "nsfw" : "sfw";
  const url = `https://api.waifu.pics/${sfwOrNsfw}/waifu`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  if (!response.ok) {
    throw await buildResponseError("waifu.pics", url, response);
  }

  let data: WaifuPicsResponse;
  try {
    data = await response.json();
  } catch (error) {
    throw buildDataError("waifu.pics", url, "Failed to parse JSON response", {
      cause: error,
    });
  }

  if (!data.url) {
    throw buildDataError(
      "waifu.pics",
      url,
      "No image URL returned from waifu.pics API",
      { data },
    );
  }

  const directUrl = data.url;

  return {
    url: directUrl,
    proxiedUrl: getProxiedImageUrl(directUrl),
  };
}

/**
 * Fetches a random anime image from Nekosia API
 */
async function fetchFromNekosia(signal?: AbortSignal): Promise<AnimeImage> {
  const url = "https://nekosia.cat/api/v1/images/catgirl";

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  if (!response.ok) {
    throw await buildResponseError("Nekosia", url, response);
  }

  let data: NekosiaResponse;
  try {
    data = await response.json();
  } catch (error) {
    throw buildDataError("Nekosia", url, "Failed to parse JSON response", {
      cause: error,
    });
  }

  if (!data.image?.original?.url) {
    throw buildDataError(
      "Nekosia",
      url,
      "No image URL returned from Nekosia API",
      { data },
    );
  }

  const directUrl = data.image.original.url;

  return {
    url: directUrl,
    proxiedUrl: getProxiedImageUrl(directUrl),
  };
}

/**
 * Fetches a random anime image from waifu.im API
 */
async function fetchFromWaifuIm(
  allowNsfw = false,
  aspect?: ImageAspectRequest,
  signal?: AbortSignal,
): Promise<AnimeImage> {
  const url = buildWaifuImSearchUrl(allowNsfw, aspect);

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  if (!response.ok) {
    throw await buildResponseError("waifu.im", url, response);
  }

  let data: WaifuImResponse;
  try {
    data = await response.json();
  } catch (error) {
    throw buildDataError("waifu.im", url, "Failed to parse JSON response", {
      cause: error,
    });
  }

  const images = data.items ?? data.images ?? [];
  if (images.length === 0) {
    throw buildDataError(
      "waifu.im",
      url,
      "No images returned from waifu.im API",
      { data },
    );
  }

  const [image] = images;
  if (!image?.url) {
    throw buildDataError(
      "waifu.im",
      url,
      "No image URL returned from waifu.im API",
      { data },
    );
  }

  const directUrl = image.url;
  const artist = image.artists?.[0] ?? image.artist;

  return {
    url: directUrl,
    proxiedUrl: getProxiedImageUrl(directUrl),
    artistName: artist?.name ?? undefined,
    artistHref:
      artist?.pixiv ?? artist?.twitter ?? artist?.deviantArt ?? undefined,
    sourceUrl: image.source ?? undefined,
    dimensions:
      image.width && image.height
        ? { width: image.width, height: image.height }
        : undefined,
  };
}

/**
 * Fetches a random image from nekos.moe
 * API: https://nekos.moe/api/v1/random/image?count=1&nsfw=false
 * Direct image: https://nekos.moe/image/{id}
 */
async function fetchFromNekosMoe(
  allowNsfw = false,
  signal?: AbortSignal,
): Promise<AnimeImage> {
  // Omitting `nsfw` returns both kinds; `nsfw=true` would return only NSFW.
  const params = new URLSearchParams({ count: "1" });
  if (!allowNsfw) {
    params.set("nsfw", "false");
  }
  const url = `https://nekos.moe/api/v1/random/image?${params.toString()}`;
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw await buildResponseError("nekos.moe", url, response);
  }
  let data: NekosMoeRandomResponse;
  try {
    data = await response.json();
  } catch (error) {
    throw buildDataError("nekos.moe", url, "Failed to parse JSON response", {
      cause: error,
    });
  }
  const img = data.images?.[0];
  if (!img?.id) {
    throw buildDataError(
      "nekos.moe",
      url,
      "No images returned from nekos.moe API",
      { data },
    );
  }
  const imageUrl = `https://nekos.moe/image/${img.id}`;
  return {
    url: imageUrl,
    proxiedUrl: getProxiedImageUrl(imageUrl),
    artistName: img.artist,
    sourceUrl: `https://nekos.moe/post/${img.id}`,
  };
}

/**
 * Fetches a random post from Danbooru (donmai.us)
 * API: https://danbooru.donmai.us/posts.json?limit=1&tags=rating:g+random:1
 */
async function fetchFromDanbooru(
  allowNsfw = false,
  aspect?: ImageAspectRequest,
  signal?: AbortSignal,
): Promise<AnimeImage> {
  const tags = [
    ...buildDanbooruRatingTags(allowNsfw),
    ...buildDanbooruAspectTags(aspect),
    "random:1",
  ];
  const apiUrl = `https://danbooru.donmai.us/posts.json?limit=1&tags=${encodeURIComponent(tags.join(" "))}`;
  const response = await fetch(apiUrl, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw await buildResponseError("danbooru", apiUrl, response);
  }

  let posts: DanbooruPost[];
  try {
    posts = await response.json();
  } catch (error) {
    throw buildDataError("danbooru", apiUrl, "Failed to parse JSON response", {
      cause: error,
    });
  }
  const post = posts?.[0];
  const url = post?.large_file_url || post?.file_url || post?.preview_file_url;
  if (!url) {
    throw buildDataError(
      "danbooru",
      apiUrl,
      "No image URL returned from danbooru API",
      { data: posts },
    );
  }
  return {
    url,
    proxiedUrl: getProxiedImageUrl(url),
    // Danbooru's copyright tag is the series the artwork is from, which is
    // exactly the title this application wants; the character tag stands in
    // when a piece is tagged with a character but no series.
    animeName:
      formatDanbooruTag(post?.tag_string_copyright) ??
      formatDanbooruTag(post?.tag_string_character),
    artistName: formatDanbooruTag(post?.tag_string_artist),
    sourceUrl: post?.source,
    dimensions:
      post?.image_width && post.image_height
        ? { width: post.image_width, height: post.image_height }
        : undefined,
  };
}

/**
 * Fetches a random SFW anime image from Pic.re
 * Docs: https://doc.pic.re/anime-api-jie-shao
 */
function fetchFromPicRe(): AnimeImage {
  // Pic.re serves a random safe-for-work anime image at this URL.
  const imageUrl = withCacheBust("https://pic.re/image");
  return {
    url: imageUrl,
    proxiedUrl: getProxiedImageUrl(imageUrl),
    sourceUrl: imageUrl,
  };
}

/**
 * Response structure for Nekos API image
 * Docs: https://github.com/Nekos-API/Nekos-API
 */
interface NekosApiImage {
  id: number;
  url: string;
  rating?: string;
  artist_name?: string | null;
  source_url?: string | null;
}

/**
 * Fetches a random anime image from Nekos API
 * Base URL: https://api.nekosapi.com/v4
 */
async function fetchFromNekosApi(
  allowNsfw = false,
  signal?: AbortSignal,
): Promise<AnimeImage> {
  const params = new URLSearchParams();
  params.set("limit", "1");
  if (!allowNsfw) {
    params.set("rating", "safe");
  }
  const baseUrl = `https://api.nekosapi.com/v4/images/random?${params.toString()}`;

  const requestInit: RequestInit = {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  };

  let requestUrl = baseUrl;
  let response: Response;

  try {
    // 먼저 원본 URL로 직접 요청을 시도한다.
    response = await fetch(requestUrl, requestInit);
  } catch (directError) {
    // CORS 우회 프록시가 설정되어 있다면, 프록시를 통해 다시 시도한다.
    const corsProxy = getCorsProxyUrl();
    if (!corsProxy) {
      throw directError instanceof Error
        ? directError
        : new Error(`Nekos API request failed: ${String(directError)}`);
    }

    const proxiedUrl = `${corsProxy}${encodeURIComponent(baseUrl)}`;
    requestUrl = proxiedUrl;

    try {
      response = await fetch(proxiedUrl, requestInit);
    } catch (proxyError) {
      const lines: string[] = [
        "Nekos API request failed via direct and CORS proxy",
        `directUrl: ${baseUrl}`,
        `proxiedUrl: ${proxiedUrl}`,
      ];
      if (directError instanceof Error && directError.message) {
        lines.push("directError:", directError.message);
      }
      if (proxyError instanceof Error && proxyError.message) {
        lines.push("proxyError:", proxyError.message);
      }
      throw new Error(lines.join("\n"), { cause: proxyError });
    }
  }

  if (!response.ok) {
    throw await buildResponseError("Nekos", requestUrl, response);
  }

  let data: NekosApiImage[] | { items?: NekosApiImage[] };
  try {
    data = await response.json();
  } catch (error) {
    throw buildDataError("Nekos", requestUrl, "Failed to parse JSON response", {
      cause: error,
    });
  }
  const images: NekosApiImage[] = Array.isArray(data)
    ? data
    : (data?.items ?? []);
  const [image] = images;

  if (!image?.url) {
    throw buildDataError(
      "Nekos",
      requestUrl,
      "No image URL returned from Nekos API",
      { data },
    );
  }

  const directUrl = image.url;

  return {
    url: directUrl,
    proxiedUrl: getProxiedImageUrl(directUrl),
    artistName: image.artist_name ?? undefined,
    sourceUrl: image.source_url ?? undefined,
  };
}

async function fetchFromWallhaven(
  aspect?: ImageAspectRequest,
  signal?: AbortSignal,
): Promise<AnimeImage> {
  const url = buildWallhavenSearchUrl(aspect);
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw await buildResponseError("Wallhaven", url, response);
  }

  let data: WallhavenResponse;
  try {
    data = await response.json();
  } catch (error) {
    throw buildDataError("Wallhaven", url, "Failed to parse JSON response", {
      cause: error,
    });
  }
  const wallpaper = data.data?.[0];
  if (!wallpaper?.path) {
    throw buildDataError(
      "Wallhaven",
      url,
      "No wallpaper URL returned from Wallhaven API",
      { data },
    );
  }
  const [resolutionWidth, resolutionHeight] = (
    wallpaper.resolution ?? ""
  ).split("x");
  const width = wallpaper.dimension_x ?? Number(resolutionWidth);
  const height = wallpaper.dimension_y ?? Number(resolutionHeight);
  // `Number("")` is 0, which is finite: a missing resolution would otherwise
  // become a 0x0 image and poison every aspect-ratio decision downstream.
  return {
    url: wallpaper.path,
    proxiedUrl: getProxiedImageUrl(wallpaper.path),
    artistName: wallpaper.uploader?.username,
    sourceUrl: wallpaper.url,
    dimensions:
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width > 0 &&
      height > 0
        ? { width, height }
        : undefined,
  };
}

/** Last bundled wallpaper handed out, so the next pick can differ. */
let lastBuiltinUrl: string | undefined;

/**
 * One of MoeMoe's own wallpapers. Also the fallback: it comes from this
 * origin, so it works when every third-party provider is down -- unlike the
 * random stock photo the fallback used to be.
 */
function fetchFromBuiltin(context: WallpaperContext): AnimeImage {
  const image = pickBuiltinWallpaper({
    currentUrl: lastBuiltinUrl,
    ...context,
  });
  lastBuiltinUrl = image.url;
  return image;
}

function validateProviderImage(
  image: AnimeImage,
  source: ImageSource,
): AnimeImage {
  if (!isSafeImageUrl(image.url, Boolean(image.isLocal))) {
    throw new Error(`Unsafe image URL returned by ${source}`);
  }
  return {
    ...image,
    source,
    proxiedUrl: isSafeHttpsUrl(image.proxiedUrl) ? image.proxiedUrl : undefined,
    sourceUrl: isSafeHttpsUrl(image.sourceUrl) ? image.sourceUrl : undefined,
    artistHref: isSafeHttpsUrl(image.artistHref) ? image.artistHref : undefined,
  };
}

/**
 * Fetches a random anime image from the configured source.
 * Provider failures are surfaced so the caller can choose and report fallbacks.
 */
export async function fetchRandomImage(
  config: ImageApiConfig = { source: "pic_re", allowNSFW: false },
): Promise<AnimeImage> {
  let { source } = config;
  const { allowNSFW = false } = config;
  const { signal } = config;
  const wallpaperContext: WallpaperContext = {
    period: config.dayPeriod,
    weather: config.weather,
  };
  const aspect: ImageAspectRequest | undefined = config.aspectPreference
    ? { preference: config.aspectPreference, viewport: config.viewport }
    : undefined;

  // If RANDOM is selected, randomly choose an API
  if (source === "random") {
    const sources: ImageSource[] = [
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
    ];
    source = sources[Math.floor(Math.random() * sources.length)];
  }

  switch (source) {
    case "nekos_best":
      return validateProviderImage(await fetchFromNekosBest(signal), source);

    case "waifu_pics":
      return validateProviderImage(
        await fetchFromWaifuPics(allowNSFW, signal),
        source,
      );

    case "nekosia":
      return validateProviderImage(await fetchFromNekosia(signal), source);

    case "waifu_im":
      return validateProviderImage(
        await fetchFromWaifuIm(allowNSFW, aspect, signal),
        source,
      );

    case "nekos_moe":
      return validateProviderImage(
        await fetchFromNekosMoe(allowNSFW, signal),
        source,
      );

    case "danbooru":
      return validateProviderImage(
        await fetchFromDanbooru(allowNSFW, aspect, signal),
        source,
      );

    case "pic_re":
      return validateProviderImage(await fetchFromPicRe(), source);

    case "nekosapi":
      return validateProviderImage(
        await fetchFromNekosApi(allowNSFW, signal),
        source,
      );

    case "wallhaven":
      return validateProviderImage(
        await fetchFromWallhaven(aspect, signal),
        source,
      );

    case "konachan":
    case "yandere":
      return validateProviderImage(
        await fetchFromMoebooru(source, allowNSFW, aspect, signal),
        source,
      );

    case "moemoe":
      return validateProviderImage(fetchFromBuiltin(wallpaperContext), source);

    case "user_uploads":
      return validateProviderImage(await fetchRandomUserImage(signal), source);

    case "local_folder":
      return validateProviderImage(await fetchFromLocalFolder(signal), source);

    case "fallback":
      return validateProviderImage(fetchFromBuiltin(wallpaperContext), source);

    default:
      throw new Error(`Unknown image source: ${source}`);
  }
}
