import { useCallback, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useApp } from "../../contexts/useApp.ts";
import { useModalAccessibility } from "../../hooks/useModalAccessibility.ts";
import { isLocalFolderSupported } from "../../services/localFolderSource.ts";

/**
 * Warns when the local-folder source is switched on in a browser that cannot
 * read folders. The settings screen never offers it there, so this only
 * happens through an imported settings file or edited storage -- and then the
 * source would fail on every attempt with nothing on screen to say why.
 *
 * Shown once per page load; "keep" leaves the setting alone, for someone who
 * syncs one settings file between Chrome and another browser.
 */
export const LocalFolderWarning = () => {
  const { t } = useTranslation();
  const { settings, updateSettings } = useApp();
  const [dismissed, setDismissed] = useState(false);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  const isOpen =
    !dismissed &&
    settings.imageSources.includes("local_folder") &&
    !isLocalFolderSupported();

  const handleKeep = useCallback(() => setDismissed(true), []);
  const handleRemove = useCallback(() => {
    const remaining = settings.imageSources.filter(
      (source) => source !== "local_folder",
    );
    updateSettings({
      imageSources: remaining.length > 0 ? remaining : ["moemoe"],
    });
    setDismissed(true);
  }, [settings.imageSources, updateSettings]);

  useModalAccessibility(isOpen, dialogRef, handleKeep);
  if (!isOpen) {
    return null;
  }

  return createPortal(
    <div className="error-modal-overlay">
      <div
        ref={dialogRef}
        className="error-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h2 id={titleId} className="error-modal-title">
          {t("localFolder.unsupported.title")}
        </h2>
        <div className="error-modal-content">
          <p className="error-modal-text">
            {t("localFolder.unsupported.description")}
          </p>
          <div className="error-modal-actions">
            <button
              type="button"
              className="error-modal-button secondary"
              onClick={handleRemove}
            >
              {t("localFolder.unsupported.remove")}
            </button>
            <button
              type="button"
              className="error-modal-button"
              onClick={handleKeep}
            >
              {t("localFolder.unsupported.keep")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
