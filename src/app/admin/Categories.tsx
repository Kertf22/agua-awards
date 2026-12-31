"use client";
import { nomineeLabels, nomineeTypes } from "@/lib/types";

import { useState } from "react";
import { cleanCategoryName } from "@/lib/participation";
import type { Category, Database, Nominee } from "@/lib/types";
import { addCategory, deleteCategory, deleteNominee, updateCategory, updateNominee } from "./actions";
import { AdminDialog } from "./AdminDialog";
import { AdminIcon } from "./AdminIcon";
import styles from "./admin.module.css";

function CategoryEditor({ category }: { category?: Category }) {
  return (
    <AdminDialog variant={category ? "edit" : "add"} title={category ? "Editar categoria" : "Nova categoria"}
      label={category ? `Editar categoria ${category.name}` : "Nova categoria"} action={category ? updateCategory : addCategory}
      confirm={category ? "Salvar" : "Criar categoria"} success={category ? "Categoria atualizada." : "Categoria criada."}>
      {category && <input type="hidden" name="id" value={category.id} />}
      <div className={styles.nameFields}>
        <label>Emoji<input name="emoji" placeholder="🏆" maxLength={8} defaultValue={category?.emoji} /></label>
        <label>Nome<input name="name" minLength={3} maxLength={60} required defaultValue={category?.name} /></label>
      </div>
      <label>Descrição <small>Opcional</small><input name="description" maxLength={200} defaultValue={category?.description} /></label>
      <label>Tipo de indicação
        <select name="nomineeType" required defaultValue={category?.nomineeType ?? ""}>
          <option value="" disabled>Escolha um tipo</option>{nomineeTypes.map(type => <option key={type} value={type}>{nomineeLabels[type]}</option>)}
        </select>
      </label>
      <small>Escolha Frase para registrar quem disse a frase separadamente de quem a enviou.</small>
      {category && <small>O novo tipo vale para próximos envios. As indicações existentes serão preservadas.</small>}
    </AdminDialog>
  );
}

function NomineeRow({ nominee, resultsVisible, isPhrase }: { nominee: Nominee; resultsVisible: boolean; isPhrase: boolean }) {
  return (
    <li className={styles.row}>
      {nominee.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.thumb} src={nominee.imageUrl} loading="lazy" alt="" />
      )}
      <div className={styles.grow}>
        <strong>{nominee.title}</strong>
        {nominee.caption && <small>{nominee.caption}</small>}
        {isPhrase && nominee.saidBy && <small>Dita por {nominee.saidBy}</small>}
        <small>{isPhrase && "Enviada por "}{nominee.author}{resultsVisible && ` · ${nominee.votes} pontos`}</small>
      </div>
      {!resultsVisible && <div className={styles.tools}>
        <AdminDialog variant="edit" title="Editar indicação" label={`Editar indicação ${nominee.title}`}
          action={updateNominee} confirm="Salvar" success="Indicação atualizada.">
          <input type="hidden" name="id" value={nominee.id} />
          <label>Legenda<input name="caption" maxLength={280} defaultValue={nominee.caption} /></label>
          <label>Indicação<input name="title" required minLength={2} maxLength={280} defaultValue={nominee.title} /></label>
          {isPhrase && <label>Dita por<input name="saidBy" maxLength={60} defaultValue={nominee.saidBy} /></label>}
          <label>{isPhrase ? "Enviada por" : "Autor"}<input name="author" maxLength={60} defaultValue={nominee.author} /></label>
        </AdminDialog>
        <AdminDialog variant="remove" title="Excluir indicação?" label={`Excluir indicação ${nominee.title}`}
          action={deleteNominee} confirm="Excluir" success="Indicação excluída.">
          <input type="hidden" name="id" value={nominee.id} />
          <p>“{nominee.title}” e seus votos serão excluídos. Essa ação não pode ser desfeita.</p>
        </AdminDialog>
      </div>}
    </li>
  );
}

function CategoryRow({ category, entries, resultsVisible }: { category: Category; entries: Nominee[]; resultsVisible: boolean }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <li className={styles.category}>
      <div className={styles.row}>
        <button className={styles.expand} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <span className={styles.arrow}><AdminIcon name="arrow" size={15} /></span>
          <span aria-hidden className={styles.emoji}>{category.emoji}</span>
          <span className={styles.grow}>
            <strong>{category.name}</strong>
            <small>{nomineeLabels[category.nomineeType]} · {entries.length === 1 ? "1 indicação" : `${entries.length} indicações`}</small>
          </span>
        </button>
        {!resultsVisible && <div className={styles.tools}>
          <CategoryEditor category={category} />
          <AdminDialog variant="remove" title="Excluir categoria?" label={`Excluir categoria ${category.name}`}
            action={deleteCategory} confirm="Excluir categoria" success="Categoria excluída.">
            <input type="hidden" name="id" value={category.id} />
            <p><strong>{category.name}</strong> será excluída junto com todas as indicações e votos. Essa ação não pode ser desfeita.</p>
          </AdminDialog>
        </div>}
      </div>
      {expanded && <div className={styles.entries}>
        {category.description && <p>{category.description}</p>}
        {entries.length ? <ul>{entries.map(nominee => <NomineeRow key={nominee.id} isPhrase={category.nomineeType === "phrase"} nominee={nominee} resultsVisible={resultsVisible} />)}</ul>
          : <p>Nenhuma indicação nesta categoria.</p>}
      </div>}
    </li>
  );
}

export function Categories({ season, categories, nominees, resultsVisible }: Database & { season?: string; resultsVisible: boolean }) {
  const [search, setSearch] = useState("");
  const needle = cleanCategoryName(search);
  const visible = categories.filter(c => c.cleanName.includes(needle));
  const entries = Map.groupBy(nominees, nominee => nominee.categoryId);
  return (
    <section aria-label="Categorias da temporada ativa">
      <div className={styles.toolbar}>
        <div className={styles.grow}>
          <h2>{season ? `Temporada ${season}` : "Sem temporada ativa"}</h2>
          <small>{categories.length === 1 ? "1 categoria" : `${categories.length} categorias`} · {nominees.length === 1 ? "1 indicação" : `${nominees.length} indicações`}</small>
        </div>
        {resultsVisible ? <small>Temporada encerrada</small> : season && <CategoryEditor />}
      </div>
      <div className={styles.sheet}>
        {categories.length > 0 && <div className={styles.search}>
          <AdminIcon name="search" />
          <input type="search" placeholder="Buscar categoria" aria-label="Buscar categoria" value={search} onChange={event => setSearch(event.target.value)} />
        </div>}
        <ul className={styles.list}>
          {visible.map(category => <CategoryRow key={category.id} category={category} entries={entries.get(category.id) ?? []} resultsVisible={resultsVisible} />)}
        </ul>
        {!visible.length && <p role="status" className={styles.empty}>{search ? "Nenhuma categoria encontrada." : "Nenhuma categoria nesta temporada."}</p>}
      </div>
    </section>
  );
}
