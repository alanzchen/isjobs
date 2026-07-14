export type PasskeyConfig = {
  rpName: string;
  rpID: string;
  origin: string;
};

export function getPasskeyConfig(): PasskeyConfig {
  const production = process.env.NODE_ENV === "production";
  const rpName = process.env.WEBAUTHN_RP_NAME?.trim() || (production ? "" : "IS Jobs");
  const rpID = process.env.WEBAUTHN_RP_ID?.trim() || (production ? "" : "localhost");
  const originValue =
    process.env.WEBAUTHN_ORIGIN?.trim() ||
    (production ? "" : process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000");

  if (!rpName || !rpID || !originValue) {
    throw new Error("Passkey configuration is incomplete");
  }

  let originUrl: URL;
  try {
    originUrl = new URL(originValue);
  } catch {
    throw new Error("Passkey origin must be a valid URL");
  }

  if (production && originUrl.protocol !== "https:") {
    throw new Error("Passkey production origin must use HTTPS");
  }

  const hostname = originUrl.hostname.toLowerCase();
  const normalizedRpID = rpID.toLowerCase();
  if (hostname !== normalizedRpID && !hostname.endsWith(`.${normalizedRpID}`)) {
    throw new Error("Passkey origin must match the relying-party ID");
  }

  return {
    rpName,
    rpID: normalizedRpID,
    origin: originUrl.origin,
  };
}
