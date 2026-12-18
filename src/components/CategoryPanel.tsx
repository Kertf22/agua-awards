"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Category } from "@/lib/types";
import { SubmitNomineeForm } from "./EnviarForms";

export function CategoryPanel({ category, children }: { category: Category; children: ReactNode }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  return (
    <div className="px-3 pb-5 pt-3 sm:px-5">
      {editing ? (
        <section className="panel-enter mx-auto max-w-xl space-y-4">
          <button type="button" onClick={() => setEditing(false)} className="py-2 text-sm font-semibold text-water-dark">
            ← Voltar às indicações
          </button>
          <h3 className="text-xl font-bold">Adicionar indicação</h3>
          <SubmitNomineeForm
            categories={[category]}
            defaultCategoryId={category.id}
            onSuccess={() => {
              setSaved(true);
              setEditing(false);
              startRefresh(() => router.refresh());
            }}
          />
        </section>
      ) : (
        <div className="panel-enter space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">Indicações</h3>
            <button
              type="button"
              className="bg-water-dark px-3 py-2 text-sm font-semibold text-foam"
              onClick={() => {
                setSaved(false);
                setEditing(true);
              }}
            >
              + Adicionar indicação
            </button>
          </div>
          {saved && !refreshing && <p role="status" className="text-sm text-water-dark">Indicação adicionada.</p>}
          {refreshing ? (
            <div role="status" className="flex items-center gap-3 py-4 text-sm text-water-dark">
              <span aria-hidden="true" className="size-5 animate-spin rounded-full border-2 border-water/30 border-t-water-dark" />
              Carregando indicações…
            </div>
          ) : children}
        </div>
      )}
    </div>
  );
}
