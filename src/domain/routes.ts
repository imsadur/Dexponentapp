export function isFarmWizardRoute(segments: string[]) {
  return (
    segments[0] === "app" &&
    segments[1] === "farms" &&
    (segments[2] === "new" ||
      segments[2] === "edit" ||
      segments[3] === "edit")
  );
}

export function farmDetailHref(id: string) {
  return `/app/farms/manage/?farm=${encodeURIComponent(id)}`;
}

export function farmEditHref(id: string) {
  return `/app/farms/edit/?farm=${encodeURIComponent(id)}`;
}

export function farmTradeHref(id: string, market?: string) {
  const pair = market ? `&market=${encodeURIComponent(market)}` : "";
  return `/app/trade/?farm=${encodeURIComponent(id)}${pair}`;
}

/** Spot DTF swap page. */
export function farmSwapHref(id: string) {
  return `/app/swap/?farm=${encodeURIComponent(id)}`;
}

/** Perpetual DTF collateral bridge page. */
export function farmBridgeHref(id: string) {
  return `/app/bridge/?farm=${encodeURIComponent(id)}`;
}

export function strategyHref(id: string) {
  return `/app/strategies/view/?dtf=${encodeURIComponent(id)}`;
}
