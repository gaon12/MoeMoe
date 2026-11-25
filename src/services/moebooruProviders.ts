import type { AnimeImage, ImageDimensions } from "../types/image.ts";
import type { ImageAspectRequest } from "./imageApiTypes.ts";
import { getTargetAspectRatio } from "./imageAspect.ts";
import {
  buildDataError,
  buildResponseError,
  getCorsProxyUrl,
  getProxiedImageUrl,
  ProviderSetupError,
} from "./imageApiUtils.ts";
import { isSafeHttpsUrl } from "../utils/safeUrl.ts";
import { isRecord } from "../utils/typeGuards.ts";

/**
 * Konachan.net and yande.re run Moebooru, which shares one post API.
 *
 * Neither sends CORS headers, so the browser cannot read their JSON directly
 * and every request goes through the configured proxy. Without a proxy these
 * sources fail like any unavailable provider and the others take over.
 *
 * Moebooru has no working shape filter for anonymous users (`ratio:` returns
 * nothing), so a few random posts are requested and the one closest to the
 * wanted shape is kept.
 */
type MoebooruSite = "konachan" | "yandere";

interface MoebooruSiteConfig {
  name: string;
  host: string;
}

const MOEBOORU_SITES: Record<MoebooruSite, MoebooruSiteConfig> = {
  // konachan.net is the safe-for-work mirror of konachan.com.
  konachan: { name: "Konachan", host: "konachan.net" },
  yandere: { name: "yande.re", host: "yande.re" },
};

/** Candidates per request. The proxy accepts at most this many. */
const MOEBOORU_CANDIDATE_COUNT = 5;

interface MoebooruPost {
  id?: number;
  jpeg_url?: string;
  file_url?: string;
  sample_url?: string;
  width?: number;
  height?: number;
  rating?: string;
}

/**
 * Moebooru ratings are `s` safe, `q` questionable, `e` explicit -- unlike
 * Danbooru, where `s` now means "sensitive". Allowing NSFW drops the filter,
 * except on konachan.net, which serves safe posts only whatever is asked.
 */
function buildMoebooruSearchUrl(
  site: MoebooruSite,
  allowNsfw: boolean,
): string {
  const tags = ["order:random"];
  if (!allowNsfw || site === "konachan") {
    tags.push("rating:s");
  }
  const params = new URLSearchParams({
    limit: String(MOEBOORU_CANDIDATE_COUNT),
    tags: tags.join(" "),
  });
  return `https://${MOEBOORU_SITES[site].host}/post.json?${params.toString()}`;
}

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;
const optionalNumber = (value: unknown): number | undefined =>
  typeof value === "number" ? value : undefined;

/** Keeps only the typed fields this module reads from a JSON post. */
function toMoebooruPost(value: unknown): MoebooruPost[] {
  if (!isRecord(value)) {
    return [];
  }
  return [
    {
      id: optionalNumber(value.id),
      jpeg_url: optionalString(value.jpeg_url),
      file_url: optionalString(value.file_url),
      sample_url: optionalString(value.sample_url),
      width: optionalNumber(value.width),
      height: optionalNumber(value.height),
      rating: optionalString(value.rating),
    },
  ];
}

function getPostDimensions(post: MoebooruPost): ImageDimensions | undefined {
  const { width, height } = post;
  return typeof width === "number" &&
    typeof height === "number" &&
    width > 0 &&
    height > 0
    ? { width, height }
    : undefined;
}

/** Full-size JPEG first: `file_url` can be a PNG several times larger. */
function getPostImageUrl(post: MoebooruPost): string | undefined {
  return [post.jpeg_url, post.file_url, post.sample_url].find((url) =>
    isSafeHttpsUrl(url),
  );
}

/**
 * Keeps the post whose shape is closest to the target. Distance is measured
 * on a log scale so 2:1 and 1:2 are equally far from square.
 */
function chooseMoebooruPost(
  posts: MoebooruPost[],
  aspect?: ImageAspectRequest,
): MoebooruPost | undefined {
  const usable = posts.filter((post) => getPostImageUrl(post));
  const target = getTargetAspectRatio(aspect);
  if (!target) {
    return usable[0];
  }

  let best: MoebooruPost | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const post of usable) {
    const dimensions = getPostDimensions(post);
    const distance = dimensions
      ? Math.abs(Math.log(dimensions.width / dimensions.height / target))
      : Number.MAX_VALUE;
    if (distance < bestDistance) {
      best = post;
      bestDistance = distance;
    }
  }
  return best;
}

async function fetchFromMoebooru(
  site: MoebooruSite,
  allowNsfw: boolean,
  aspect?: ImageAspectRequest,
  signal?: AbortSignal,
): Promise<AnimeImage> {
  const { name, host } = MOEBOORU_SITES[site];
  const apiUrl = buildMoebooruSearchUrl(site, allowNsfw);
  const proxy = getCorsProxyUrl();
  if (!proxy) {
    throw new ProviderSetupError(
      `${name} does not allow cross-origin requests; configure VITE_FIX_CORS_API_URL to use it`,
    );
  }

  const requestUrl = `${proxy}${encodeURIComponent(apiUrl)}`;
  const response = await fetch(requestUrl, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw await buildResponseError(name, requestUrl, response);
  }

  let posts: unknown;
  try {
    posts = await response.json();
  } catch (error) {
    throw buildDataError(name, requestUrl, "Failed to parse JSON response", {
      cause: error,
    });
  }

  const post = Array.isArray(posts)
    ? chooseMoebooruPost(posts.flatMap(toMoebooruPost), aspect)
    : undefined;
  const url = post ? getPostImageUrl(post) : undefined;
  if (!(post && url)) {
    throw buildDataError(name, requestUrl, `No image returned from ${name}`, {
      data: posts,
    });
  }

  return {
    url,
    proxiedUrl: getProxiedImageUrl(url),
    // The post page, rather than `source`, which is often a dead or
    // cleartext pixiv link.
    sourceUrl:
      typeof post.id === "number"
        ? `https://${host}/post/show/${post.id}`
        : undefined,
    dimensions: getPostDimensions(post),
  };
}

export {
  buildMoebooruSearchUrl,
  chooseMoebooruPost,
  fetchFromMoebooru,
  MOEBOORU_CANDIDATE_COUNT,
};
export type { MoebooruSite };
