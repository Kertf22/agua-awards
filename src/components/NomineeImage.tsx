"use client";

import { useRef } from "react";

export function NomineeImage({ src, title }: { src: string; title: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        aria-label={`Ampliar imagem de ${title}`}
        className="block h-full w-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-water-dark"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" loading="lazy" />
      </button>
      <dialog
        ref={dialogRef}
        aria-label={`Imagem de ${title}`}
        className="m-auto max-h-[95dvh] max-w-[95vw] overflow-auto rounded-lg bg-card p-3 shadow-xl backdrop:bg-black/75"
      >
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={() => dialogRef.current?.close()} className="rounded px-3 py-2 text-sm font-semibold text-ink hover:bg-foam">
            Fechar ✕
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={title} className="max-w-none" />
      </dialog>
    </>
  );
}
