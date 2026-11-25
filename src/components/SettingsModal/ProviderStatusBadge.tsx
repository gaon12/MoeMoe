import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { ImageSource } from "../../types/image.ts";
import {
  getProviderHealth,
  getProviderHealthSnapshot,
  subscribeProviderHealth,
  type ProviderHealth,
} from "../../services/providerHealth.ts";

/** Sources with nothing remote to check. */
const UNMONITORED_SOURCES: ReadonlySet<ImageSource> = new Set([
  "moemoe",
  "user_uploads",
]);

function formatCheckedAt(health: ProviderHealth, locale: string): string {
  if (health.checkedAt === undefined) {
    return "";
  }
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(health.checkedAt);
}

/**
 * A coloured dot beside a source in settings: working, failing, needs the
 * CORS proxy, or not tried yet this session. The full reason is in the
 * accessible name and the tooltip.
 */
export const ProviderStatusBadge = ({ source }: { source: ImageSource }) => {
  const { t, i18n } = useTranslation();
  const healthMap = useSyncExternalStore(
    subscribeProviderHealth,
    getProviderHealthSnapshot,
  );

  if (UNMONITORED_SOURCES.has(source)) {
    return null;
  }

  const health = getProviderHealth(source, healthMap);
  const time = formatCheckedAt(health, i18n.language);
  let label: string;
  switch (health.state) {
    case "ok":
      label = t("settings.providerStatus.ok", { time });
      break;
    case "failing":
      label = t("settings.providerStatus.failing", {
        failures: health.consecutiveFailures,
        error: health.lastError ?? "",
        time,
      });
      break;
    case "needs-proxy":
      label = t("settings.providerStatus.needsProxy");
      break;
    case "needs-setup":
      label = t("settings.providerStatus.needsSetup", {
        error: health.lastError ?? "",
      });
      break;
    default:
      label = t("settings.providerStatus.unchecked");
  }

  return (
    <span
      className={`provider-status provider-status-${health.state}`}
      role="img"
      aria-label={label}
      title={label}
    />
  );
};
