import type { PropKind, Token, TokenKind } from "./tweaks";

export const fieldKind = (k: TokenKind): PropKind | "text" =>
  k === "color" || k === "palette" ? "color" : k === "size" ? "size" : k === "weight" ? "weight" : k === "radius" ? "radius" : k === "spacing" ? "length" : k === "leading" ? "leading" : k === "tracking" ? "tracking" : "text";

export function Specimen({ t, value, small }: { t: Token; value?: string; small?: boolean }) {
  const v = value ?? t.resolved;
  const cls = `spec spec-${t.kind}${small ? " small" : ""}`;
  if (t.kind === "color" || t.kind === "palette") return <span className={cls} style={{ background: v }} />;
  if (t.kind === "size") return <span className={cls} style={{ fontSize: small ? undefined : v }}>Aa</span>;
  if (t.kind === "weight") return <span className={cls} style={{ fontWeight: Number(v) || undefined }}>Aa</span>;
  if (t.kind === "family") return <span className={cls} style={{ fontFamily: v }}>Aa</span>;
  if (t.kind === "radius") return <span className={cls} style={{ borderTopLeftRadius: v }} />;
  if (t.kind === "shadow") return <span className={cls} style={{ boxShadow: v }} />;
  return <span className={cls}>{small ? "" : v}</span>;
}
