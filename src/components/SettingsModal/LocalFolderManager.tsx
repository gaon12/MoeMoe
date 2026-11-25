import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  chooseLocalFolder,
  forgetLocalFolder,
  getLocalFolderStatus,
  refreshLocalFolderStatus,
  regrantLocalFolder,
  subscribeLocalFolder,
} from "../../services/localFolderSource.ts";
import { toError } from "../../utils/typeGuards.ts";

interface LocalFolderManagerProps {
  /** Called when a folder becomes usable, to switch the source on. */
  onFolderReady: () => void;
  /** Called when the folder is forgotten, to switch the source off. */
  onFolderRemoved: () => void;
}

/**
 * Pick, re-authorise or forget the wallpaper folder. Rendered only in
 * browsers that support it (see isLocalFolderSupported).
 */
export const LocalFolderManager = ({
  onFolderReady,
  onFolderRemoved,
}: LocalFolderManagerProps) => {
  const { t } = useTranslation();
  const status = useSyncExternalStore(
    subscribeLocalFolder,
    getLocalFolderStatus,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    refreshLocalFolderStatus().catch(() => undefined);
  }, []);

  const run = useCallback(
    async (action: () => Promise<boolean>, onSuccess?: () => void) => {
      setBusy(true);
      setError(null);
      try {
        if (await action()) {
          onSuccess?.();
        }
      } catch (caught) {
        setError(toError(caught).message);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const handleChoose = useCallback(() => {
    run(chooseLocalFolder, onFolderReady).catch(() => undefined);
  }, [onFolderReady, run]);
  const handleRegrant = useCallback(() => {
    run(regrantLocalFolder, onFolderReady).catch(() => undefined);
  }, [onFolderReady, run]);
  const handleForget = useCallback(() => {
    run(async () => {
      await forgetLocalFolder();
      return true;
    }, onFolderRemoved).catch(() => undefined);
  }, [onFolderRemoved, run]);

  let summary: string;
  if (!status.name) {
    summary = t("localFolder.none");
  } else if (status.permission === "granted") {
    summary = t("localFolder.ready", {
      name: status.name,
      count: status.imageCount ?? 0,
    });
  } else {
    summary = t("localFolder.needsPermission", { name: status.name });
  }

  return (
    <div className="settings-option">
      <span className="settings-label">{t("localFolder.title")}</span>
      <p className="settings-description">{t("localFolder.description")}</p>
      <p className="settings-description" aria-live="polite">
        {summary}
      </p>
      <div className="source-actions">
        <button
          type="button"
          className="settings-button settings-button-secondary"
          onClick={handleChoose}
          disabled={busy}
        >
          {status.name ? t("localFolder.change") : t("localFolder.choose")}
        </button>
        {status.name && status.permission !== "granted" ? (
          <button
            type="button"
            className="settings-button settings-button-secondary"
            onClick={handleRegrant}
            disabled={busy}
          >
            {t("localFolder.regrant")}
          </button>
        ) : null}
        {status.name ? (
          <button
            type="button"
            className="settings-button settings-button-secondary"
            onClick={handleForget}
            disabled={busy}
          >
            {t("localFolder.forget")}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="settings-description" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
};
