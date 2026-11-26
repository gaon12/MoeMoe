import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useState,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import type { AnimeImage, ImageSource } from "../../types/image.ts";
import type {
  ImageAspectPreference,
  ImageFitMode,
  LetterboxFillMode,
  WallpaperTransition,
} from "../../types/settings.ts";
import type { WallpaperFeedback } from "../../utils/wallpaperPreferences.ts";
import { getSafeHttpsUrl } from "../../utils/safeUrl.ts";
import { getCorsProxyUrl } from "../../services/imageApiUtils.ts";
import { getDayPeriod } from "../../services/builtinWallpapers.ts";
import { ImageErrorDialog, ImageMetadataDialog } from "./ImageDialogs.tsx";
import { ImageAttribution } from "./ImageAttribution.tsx";
import {
  buildIssueUrl,
  buildMetadataText,
  DEFAULT_LETTERBOX_COLOR,
  getLetterboxBackgroundColor,
  toCssUrl,
} from "./imageMetadata.ts";
import { useBackdropBrightness } from "./useBackdropBrightness.ts";
import { useLetterboxColor } from "./useLetterboxColor.ts";
import { useWallpaperLoader } from "./useWallpaperLoader.ts";
import "./ImageBackground.css";

const COPY_STATE_RESET_DELAY_MS = 2000;
/** Matches the fade in ImageBackground.css. */
const CROSSFADE_MS = 1200;
/** How long the outgoing animation runs before the new image is swapped in. */
const TRANSITION_DELAYS: Record<WallpaperTransition, number> = {
  blur: 300,
  crossfade: 0,
  kenburns: 0,
  none: 0,
};
const DEFAULT_SOURCES: readonly ImageSource[] = ["moemoe", "pic_re"];
const NO_URLS: readonly string[] = [];
const NO_FEEDBACK: readonly WallpaperFeedback[] = [];

type CopyState = "idle" | "copied" | "failed";

interface ImageBackgroundProps {
  imageSources?: readonly ImageSource[];
  allowNSFW?: boolean;
  matchTimeOfDay?: boolean;
  matchWeather?: boolean;
  transition?: WallpaperTransition;
  autoContrast?: boolean;
  imageFitMode?: ImageFitMode;
  imageAspectPreference?: ImageAspectPreference;
  letterboxFillMode?: LetterboxFillMode;
  letterboxCustomColor?: string;
  onImageLoad?: (image: AnimeImage) => void;
  onImageError?: (error: Error) => void;
  excludedUrls?: readonly string[];
  feedback?: readonly WallpaperFeedback[];
  ref?: RefObject<ImageBackgroundHandle | null>;
}

/**
 * The wallpaper being replaced, kept on screen under the new one while it
 * fades in, for the cross-fading transitions.
 */
function useOutgoingImage(
  current: AnimeImage | null,
  transition: WallpaperTransition,
): AnimeImage | null {
  const [shown, setShown] = useState<AnimeImage | null>(current);
  const [outgoing, setOutgoing] = useState<AnimeImage | null>(null);
  const fades = transition === "crossfade" || transition === "kenburns";

  // Adjusting state during render, the React-recommended way to derive state
  // from a changed prop without an extra commit.
  if (current !== shown) {
    setOutgoing(fades ? shown : null);
    setShown(current);
  }

  useEffect(() => {
    if (!outgoing) {
      return;
    }
    const timer = globalThis.setTimeout(() => setOutgoing(null), CROSSFADE_MS);
    return () => globalThis.clearTimeout(timer);
  }, [outgoing]);

  return outgoing;
}

/** Copies `text`, reporting the outcome and resetting it after a moment. */
function useCopyToClipboard() {
  const [state, setState] = useState<CopyState>("idle");
  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      globalThis.setTimeout(() => setState("idle"), COPY_STATE_RESET_DELAY_MS);
    } catch {
      setState("failed");
    }
  }, []);
  const reset = useCallback(() => setState("idle"), []);
  return { state, copy, reset };
}

export interface ImageBackgroundHandle {
  refresh: () => void;
  /** Re-display an already seen wallpaper without contacting a provider. */
  showImage: (image: AnimeImage) => void;
}

export const ImageBackground = ({
  imageSources = DEFAULT_SOURCES,
  allowNSFW = false,
  matchTimeOfDay = true,
  matchWeather = true,
  transition = "blur",
  autoContrast = true,
  imageFitMode = "contain",
  imageAspectPreference = "screen",
  letterboxFillMode = "blur",
  letterboxCustomColor = DEFAULT_LETTERBOX_COLOR,
  onImageLoad,
  onImageError,
  excludedUrls = NO_URLS,
  feedback = NO_FEEDBACK,
  ref,
}: ImageBackgroundProps) => {
  const { t } = useTranslation();
  const {
    currentImage,
    isTransitioning,
    errorMessage,
    setErrorMessage,
    preloadedElementRef,
    refresh,
    showImage,
  } = useWallpaperLoader({
    sources: imageSources,
    allowNSFW,
    aspectPreference: imageAspectPreference,
    matchTimeOfDay,
    matchWeather,
    transitionDelayMs: TRANSITION_DELAYS[transition],
    excludedUrls,
    feedback,
    onImageLoad,
    onImageError,
  });
  const edgeColor = useLetterboxColor(
    currentImage,
    preloadedElementRef,
    imageFitMode,
    letterboxFillMode,
  );
  useBackdropBrightness(currentImage, preloadedElementRef, autoContrast);
  const outgoingImage = useOutgoingImage(currentImage, transition);
  const errorCopy = useCopyToClipboard();
  const metadataCopy = useCopyToClipboard();
  const [isMetadataOpen, setIsMetadataOpen] = useState(false);
  // Read once: the demo only covers the first load, so it never needs to
  // follow the clock.
  const [demoPeriod] = useState(() => getDayPeriod(new Date()));

  useImperativeHandle(
    ref,
    () => ({
      refresh: () => {
        setIsMetadataOpen(false);
        errorCopy.reset();
        refresh().catch(() => undefined);
      },
      showImage: (image: AnimeImage) => {
        setIsMetadataOpen(false);
        showImage(image);
      },
    }),
    [errorCopy.reset, refresh, showImage],
  );

  const handleImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
    // The preload path already walks direct URL then proxy, but an image put
    // on screen without preloading -- history navigation, or applying a
    // favourite whose provider has since dropped the original -- gets its one
    // retry here.
    const element = event.currentTarget;
    const fallbackUrl = currentImage?.proxiedUrl;
    if (fallbackUrl && element.src !== fallbackUrl) {
      element.crossOrigin = "anonymous";
      element.src = fallbackUrl;
      return;
    }

    const lines = ["Failed to display image element."];
    if (currentImage) {
      lines.push(`imageUrl: ${currentImage.url}`);
      if (currentImage.sourceUrl) {
        lines.push(`sourceUrl: ${currentImage.sourceUrl}`);
      }
      if (currentImage.animeName) {
        lines.push(`animeName: ${currentImage.animeName}`);
      }
    }
    const error = new Error(lines.join("\n"));
    setErrorMessage(error.message);
    onImageError?.(error);
  };

  const handleRetry = useCallback(() => {
    errorCopy.reset();
    refresh().catch(() => undefined);
  }, [errorCopy.reset, refresh]);
  const handleCloseError = useCallback(
    () => setErrorMessage(null),
    [setErrorMessage],
  );
  const handleShowMetadata = useCallback(() => {
    metadataCopy.reset();
    setIsMetadataOpen(true);
  }, [metadataCopy.reset]);
  const handleCloseMetadata = useCallback(() => setIsMetadataOpen(false), []);
  const handleCopyError = useCallback(() => {
    errorCopy.copy(errorMessage ?? "").catch(() => undefined);
  }, [errorCopy.copy, errorMessage]);

  const metadataText = currentImage
    ? buildMetadataText(currentImage, getCorsProxyUrl())
    : "";
  const handleCopyMetadata = useCallback(() => {
    metadataCopy.copy(metadataText).catch(() => undefined);
  }, [metadataCopy.copy, metadataText]);
  const githubIssueUrl = buildIssueUrl(
    getSafeHttpsUrl(import.meta.env.VITE_GITHUB_REPO_URL),
    t("image.error.issueTitle"),
    `${t("image.error.issueBodyLabel")}:\n\n${errorMessage ?? t("image.error.unknown")}`,
  );

  /**
   * `cover` fills the viewport by cropping, and anchoring to the top keeps
   * subjects -- which in this artwork sit near the top -- in frame. `contain`
   * fits the whole image and letterboxes the remainder, so it has to be
   * centred: anchoring to the top puts the entire bar along the bottom edge.
   */
  const objectPosition =
    imageFitMode === "cover" ? "center top" : "center center";
  const isBlurFill = letterboxFillMode === "blur";

  return (
    <>
      <div className="image-background">
        <div className="background-overlay" />

        {/* Demo art for this time of day while the first wallpaper loads. */}
        {currentImage ? null : (
          <picture>
            <source srcSet={`/demo/${demoPeriod}.avif`} type="image/avif" />
            <img
              src={`/demo/${demoPeriod}.webp`}
              alt="Demo background"
              className="background-image"
              style={{ objectFit: imageFitMode, objectPosition }}
            />
          </picture>
        )}

        {currentImage ? (
          <>
            {imageFitMode === "contain" && (
              <div
                className="letterbox-background"
                style={{
                  backgroundColor: getLetterboxBackgroundColor(
                    letterboxFillMode,
                    letterboxCustomColor,
                    edgeColor,
                  ),
                  backgroundImage: isBlurFill
                    ? toCssUrl(currentImage.url)
                    : "none",
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  filter: isBlurFill ? "blur(50px) brightness(0.5)" : "none",
                }}
              />
            )}

            {outgoingImage ? (
              <img
                // Same key and classes it had while current, so React keeps
                // the very element: a Ken Burns zoom carries on under the
                // incoming image instead of snapping back to its start.
                key={outgoingImage.url}
                src={outgoingImage.url}
                alt=""
                className={`background-image transition-${transition} background-image-outgoing`}
                style={{ objectFit: imageFitMode, objectPosition }}
                aria-hidden="true"
              />
            ) : null}
            <img
              // A fresh element per wallpaper replays the fade-in; the blur
              // transition instead needs one element whose filter relaxes.
              key={
                transition === "crossfade" || transition === "kenburns"
                  ? currentImage.url
                  : "wallpaper"
              }
              src={currentImage.url}
              alt="Anime Background"
              className={[
                "background-image",
                `transition-${transition}`,
                isTransitioning && transition === "blur" ? "transitioning" : "",
              ].join(" ")}
              style={{ objectFit: imageFitMode, objectPosition }}
              onError={handleImageError}
              aria-hidden="true"
            />
            <ImageAttribution
              image={currentImage}
              onShowMetadata={handleShowMetadata}
            />
          </>
        ) : null}
      </div>
      <ImageErrorDialog
        isOpen={errorMessage !== null}
        errorMessage={errorMessage}
        copyState={errorCopy.state}
        githubIssueUrl={githubIssueUrl}
        onCopy={handleCopyError}
        onRetry={handleRetry}
        onClose={handleCloseError}
      />
      <ImageMetadataDialog
        isOpen={isMetadataOpen && currentImage !== null}
        metadataText={metadataText}
        copyState={metadataCopy.state}
        onCopy={handleCopyMetadata}
        onClose={handleCloseMetadata}
      />
    </>
  );
};
