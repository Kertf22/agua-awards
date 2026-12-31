"use client";

import { useState, type ReactNode } from "react";
import type { Category } from "@/lib/types";
import { SubmitNomineeForm } from "./EnviarForms";

export function CategoryPanel({ category, closed, children }: { category: Category; closed: boolean; children: ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  return (
    <div className="pt-2 sm:px-5 sm:pb-5 sm:pt-3">
      {editing && !closed ? (
        <section className="panel-enter mx-auto max-w-xl space-y-4 px-3 pb-3 sm:px-0 sm:pb-0">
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
            }}
          />
        </section>
      ) : (
        <div className="panel-enter space-y-2 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">Indicações</h3>
            {!closed && <button
              type="button"
              className="py-2 text-sm font-semibold text-water-dark sm:bg-water-dark sm:px-3 sm:text-foam"
              onClick={() => {
                setSaved(false);
                setEditing(true);
              }}
            >
              + Adicionar indicação
            </button>}
          </div>
          {saved && <p role="status" className="px-3 text-sm text-water-dark sm:px-0">Indicação adicionada.</p>}
          {children}
        </div>
      )}
    </div>
  );
}
