import type { SVGProps } from "react";

/** Gota d'água — marca do Água Awards. Herda cor via currentColor. */
export function Droplet({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden
      className={className}
      {...props}
    >
      <path
        d="M16 2.2s-10 10.6-10 17.2a10 10 0 0 0 20 0C26 12.8 16 2.2 16 2.2Z"
        fill="currentColor"
      />
      <path
        d="M11.4 19.4a5 5 0 0 0 4.5 4.6"
        stroke="white"
        strokeOpacity="0.82"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
