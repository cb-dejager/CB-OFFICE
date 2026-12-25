'use client';

import { useState } from 'react';
import { Check, ChevronDown, ListChecks, Sparkles } from 'lucide-react';
import { fillFields, openFields, tokenLabel } from '@/lib/document-fields';
import type { Draft } from '@/lib/drafts';
import { useOffice } from './OfficeProvider';

function FieldRow({ field, doc }: { field: string; doc: Draft }) {
  const { t, de } = useOffice();
  const hint = field === 'sender' ? doc.senderName : field === 'recipient' ? doc.recipientName : '';
  const [input, setInput] = useState('');
  return (
    <div className="template-row">
      <label className="form-label">
        <span>{tokenLabel(field, de)}</span>
        <input
          type="text"
          name={field}
          autoComplete="off"
          maxLength={100}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={hint || tokenLabel(field, de)}
        />
      </label>
      {!!hint && hint !== input && (
        <button type="button" className="mini-link" onClick={() => setInput(hint)}>
          <Sparkles size={12} />
          {t('Gebruik', 'Übernehmen')}: {hint}
        </button>
      )}
    </div>
  );
}

export function FieldHelp({ doc, apply }: { doc: Draft; apply: (patch: Partial<Draft>) => void }) {
  const { t, de } = useOffice();
  const fields = openFields(doc);
  const [expanded, setExpanded] = useState(true);
  const [error, setError] = useState('');
  if (!fields.length) return null;
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const replacements = new Map<string, string>();
    for (const [key, value] of new FormData(e.currentTarget))
      if (typeof value === 'string' && value.trim()) replacements.set(key, value.trim());
    if (!replacements.size) {
      setError(t('Vul ten minste één veld in.', 'Fülle mindestens ein Feld aus.'));
      return;
    }
    const patch = fillFields(doc, replacements);
    if (
      (patch.subject || '').length > 240 ||
      (patch.title || '').length > 240 ||
      (patch.body || '').length > 30000
    ) {
      setError(t('Kort de ingevulde tekst in.', 'Kürze den eingefügten Text.'));
      return;
    }
    setError('');
    apply(patch);
  }
  return (
    <div className="template-helper">
      <button
        type="button"
        className="helper-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <ListChecks size={18} />
        {t('Invulhulp', 'Ausfüllhilfe')}{' '}
        <span>
          {fields.length} {de ? 'offen' : 'open'}
        </span>
        <ChevronDown size={15} />
      </button>
      <form hidden={!expanded} onSubmit={submit}>
        <div className="template-fields">
          {fields.map((field) => (
            <FieldRow key={field} field={field} doc={doc} />
          ))}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="cb-btn cb-btn-violet" type="submit">
          <Check size={15} />
          {t('Invullen in brief', 'In Brief übernehmen')}
        </button>
      </form>
    </div>
  );
}
