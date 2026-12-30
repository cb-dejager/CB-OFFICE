'use client';

import type { ReactNode } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  CircleAlert,
  FileText,
  Mail,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Avatar, Button, Card, Chip, Field, Input, Progress, Reveal, Select, Skeleton, Textarea, Toast } from '@/components/UI';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Reveal as="section" className="design-section">
      <h2 className="font-display design-title">{title}</h2>
      {children}
    </Reveal>
  );
}

export default function DesignShowcase() {
  return (
    <main className="design-page">
      <div className="wrap design-inner">
        <header className="design-hero">
          <p className="design-eyebrow">CollaBrains Office · Designtaal</p>
          <h1 className="font-display">
            Eén taal voor <span className="cb-gradient-text">alles</span>
          </h1>
          <p>
            Tokens, componenten, elementen en animaties — gebouwd op de bestaande <code>.cb-*</code> klassen.
            Nieuwe schermen gebruiken de primitives uit <code>src/components/UI.tsx</code>. Regels: <code>docs/DESIGN.md</code>.
          </p>
          <div className="design-row">
            <Button size="lg">
              Primaire actie <ArrowRight size={18} />
            </Button>
            <Button variant="ghost" size="lg">
              Secundair
            </Button>
            <Chip tone="violet" dot>
              Live voorbeeld
            </Chip>
          </div>
        </header>

        <Section title="Kleuren & tokens">
          <div className="design-swatches">
            {[
              ['--color-brand', '#7043ed', 'Brand'],
              ['--color-brand-deep', '#5b32d6', 'Brand deep'],
              ['--color-brand-bright', '#9970ff', 'Brand bright'],
              ['--color-ink', '#151526', 'Ink'],
              ['--color-mute', '#6b6a7c', 'Mute'],
              ['--color-canvas', '#f6f6fb', 'Canvas'],
              ['--color-ok', '#219869', 'OK'],
              ['--color-danger', '#cf3547', 'Danger'],
            ].map(([token, hex, name]) => (
              <div className="design-swatch" key={token}>
                <span className="design-swatch-color" style={{ background: `var(${token})` }} />
                <b>{name}</b>
                <code>{hex}</code>
              </div>
            ))}
          </div>
          <p className="design-note">
            Radius: <code>--cb-r-sm/md/lg/xl</code> · Schaduw: <code>--cb-shadow-sm/md/lg/xl</code> · Beweging:{' '}
            <code>--cb-dur-fast/base/slow</code> + <code>--cb-ease / --cb-ease-out / --cb-ease-spring</code>
          </p>
        </Section>

        <Section title="Knoppen">
          <div className="design-row">
            <Button variant="violet">Violet</Button>
            <Button variant="ink">Ink</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="soft">Soft</Button>
            <Button variant="danger">
              <Trash2 size={16} /> Verwijderen
            </Button>
          </div>
          <div className="design-row">
            <Button size="sm">Klein</Button>
            <Button size="md">Standaard</Button>
            <Button size="lg">Groot</Button>
            <Button loading>Bezig…</Button>
            <Button disabled>Uitgeschakeld</Button>
          </div>
        </Section>

        <Section title="Kaarten, chips & feedback">
          <div className="design-grid">
            <Card hover>
              <h3>Standaard kaart</h3>
              <p>Hover tilt licht op. Gebruik voor lijsten en overzichten.</p>
              <div className="design-row">
                <Chip tone="ok" icon={Check}>
                  Gelukt
                </Chip>
                <Chip tone="warn" dot>
                  Wacht
                </Chip>
                <Chip tone="danger" icon={CircleAlert}>
                  Fout
                </Chip>
                <Chip tone="info">Info</Chip>
              </div>
            </Card>
            <Card accent>
              <h3>Accent kaart</h3>
              <p>Met bovenrand in brandkleur voor belangrijke inhoud.</p>
              <Progress value={68} label="Voortgang 68%" />
            </Card>
            <Card flat>
              <h3>Platte kaart</h3>
              <div className="design-stack">
                <Skeleton height={14} />
                <Skeleton height={14} width="70%" />
                <Skeleton height={14} width="45%" />
              </div>
            </Card>
            <div className="design-stack">
              <Toast tone="ok">Opgeslagen.</Toast>
              <Toast tone="error">Verzenden is niet gelukt.</Toast>
              <div className="design-row">
                <Avatar name="Colla Brains" />
                <Avatar name="Braini" />
                <span className="design-note">Avatars met initialen</span>
              </div>
            </div>
          </div>
        </Section>

        <Section title="Formulieren">
          <div className="design-grid">
            <Field label="Naam" hint="Zoals op je briefhoofd.">
              <Input placeholder="Je naam" defaultValue="Colla Brains" />
            </Field>
            <Field label="Taal" error="Kies een taal.">
              <Select invalid defaultValue="">
                <option value="" disabled>
                  Kies…
                </option>
                <option value="nl">Nederlands</option>
                <option value="de">Deutsch</option>
              </Select>
            </Field>
            <div className="design-span">
              <Field label="Bericht">
                <Textarea rows={3} placeholder="Schrijf je brief…" />
              </Field>
            </div>
          </div>
        </Section>

        <Section title="Animaties">
          <div className="design-grid">
            <Card>
              <p className="animate-fade-up">fade-up — entree van onder</p>
              <p className="animate-fade-in">fade-in — zachte entree</p>
              <p className="animate-scale-in">scale-in — veerkrachtig</p>
            </Card>
            <Card>
              <p className="animate-float">float — zweven</p>
              <p className="animate-pulse-soft">pulse-soft — pulseren</p>
              <p>
                <Sparkles size={16} className="design-inline" /> Reveal — verschijnt bij scrollen (deze pagina gebruikt het)
              </p>
            </Card>
          </div>
          <p className="design-note">
            Alles respecteert <code>prefers-reduced-motion</code>. Stagger met <code>.cb-stagger</code> + <code>--cb-i</code>.
          </p>
        </Section>

        <Section title="Icoon-knoppen & meldingen">
          <div className="design-row">
            <button className="icon-ctrl" aria-label="Meldingen">
              <Bell size={18} />
            </button>
            <button className="icon-ctrl" aria-label="Mail">
              <Mail size={18} />
            </button>
            <button className="icon-ctrl" aria-label="Document">
              <FileText size={18} />
            </button>
            <span className="soft-icon">
              <Sparkles size={19} />
            </span>
            <span className="design-note">icon-ctrl · soft-icon</span>
          </div>
        </Section>

        <footer className="design-footer">
          <p>
            Dit is een ontwikkel-voorbeeld zonder data. In productie staat het op <code>noindex</code> en is het niet gelinkt.
            Zie <code>docs/DESIGN.md</code> voor tokens, regels en hoe je een component toevoegt.
          </p>
        </footer>
      </div>
    </main>
  );
}
