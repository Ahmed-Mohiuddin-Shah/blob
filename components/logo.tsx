type Props = {
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
};

/** Never below 48px: the lettering stops being readable. For smaller spots use /icons/face.png. */
const sizes = { xs: 56, sm: 64, md: 112, lg: 260 };

export function Logo({ size = "md", className = "" }: Props) {
  const px = sizes[size];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
    <img
      src={px <= 112 ? "/icons/logo-small.webp" : "/icons/logo.webp"}
      alt="BLOB"
      width={px}
      height={px}
      className={`object-contain ${className}`}
      style={{ width: px, height: px }}
    />
  );
}

/** The logo without its own splash of colour, to float on <MetaBalls>, which is the splash. */
export function LogoInner({ className = "" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
    <img
      src="/icons/logo-inner.webp"
      alt="BLOB"
      width={680}
      height={538}
      className={`h-auto ${className}`}
    />
  );
}
