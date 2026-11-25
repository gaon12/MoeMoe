import { useTranslation } from "react-i18next";
import type { AnimeImage } from "../../types/image.ts";
import { getProviderDisplayName } from "../../services/providerNames.ts";
import { getOriginalUrl } from "./imageMetadata.ts";

interface ImageAttributionProps {
  image: AnimeImage;
  onShowMetadata: () => void;
}

/**
 * Title and artist in the corner, linking to the original when there is one.
 *
 * Most providers return no series name, so the provider's name stands in for
 * a title rather than an "untitled" placeholder on most wallpapers.
 */
export const ImageAttribution = ({
  image,
  onShowMetadata,
}: ImageAttributionProps) => {
  const { t } = useTranslation();

  const title =
    image.animeName?.trim() ||
    (image.isLocal ? t("image.attribution.userImage") : undefined) ||
    getProviderDisplayName(image.source) ||
    t("image.attribution.untitled");
  const artist =
    image.artistName?.trim() || t("image.attribution.unknownArtist");

  const content = (
    <>
      <span className="artwork-title">{title}</span>
      <span className="artwork-separator"> - </span>
      <span className="artwork-artist">{artist}</span>
    </>
  );

  return (
    <div className="image-attribution">
      {image.isLocal ? (
        <span className="artwork-link">{content}</span>
      ) : (
        <a
          href={getOriginalUrl(image)}
          target="_blank"
          rel="noopener noreferrer"
          className="artwork-link"
          title={t("image.attribution.openOriginal")}
          aria-label={t("image.attribution.openOriginal")}
        >
          {content}
        </a>
      )}
      {!(image.animeName || image.artistName) && (
        <button
          type="button"
          className="metadata-link-button"
          onClick={onShowMetadata}
          aria-label={t("image.metadata.title")}
        />
      )}
    </div>
  );
};
