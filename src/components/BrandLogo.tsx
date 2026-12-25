import Image from "next/image";

interface BrandLogoProps {
  className?: string;
  priority?: boolean;
}

export function BrandLogo({ className, priority = false }: BrandLogoProps) {
  return (
    <Image
      src="/images/fleetcore-logo-dark.png"
      alt="FleetCore"
      width={1064}
      height={226}
      priority={priority}
      unoptimized
      className={className}
    />
  );
}
