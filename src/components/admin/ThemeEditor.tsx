import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type CSSProperties,
  type ChangeEvent,
} from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useTenantTheme } from '../../hooks/useTheme';
import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';
import { DEFAULT_THEME, FONT_OPTIONS } from '../../types/theme';
import type { TenantTheme, ThemeFont } from '../../types/theme';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface ThemeEditorProps {
  tenantId: string;
  slug: string;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const sectionStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-4)',
};

const labelStyle: CSSProperties = {
  fontSize: 'var(--text-sm)',
  fontWeight: 600,
  color: 'var(--color-text-secondary)',
  marginBottom: 'var(--space-1)',
};

const colorRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-3)',
};

const colorPreviewStyle = (color: string): CSSProperties => ({
  width: '36px',
  height: '36px',
  borderRadius: 'var(--radius-md)',
  border: '2px solid var(--color-border)',
  backgroundColor: color,
  flexShrink: 0,
});

const colorInputStyle: CSSProperties = {
  width: '56px',
  height: '36px',
  padding: '2px',
  border: '2px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  backgroundColor: 'transparent',
};

const hexInputStyle: CSSProperties = {
  flex: 1,
  border: '2px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  padding: 'var(--space-2) var(--space-3)',
  fontSize: 'var(--text-sm)',
  fontFamily: 'var(--font-body)',
  color: 'var(--color-text)',
  backgroundColor: 'var(--color-bg-card)',
  outline: 'none',
};

const fontCardStyle = (selected: boolean): CSSProperties => ({
  flex: '1 1 calc(50% - var(--space-2))',
  padding: 'var(--space-3) var(--space-4)',
  borderRadius: 'var(--radius-md)',
  border: selected ? '2px solid var(--color-primary)' : '2px solid var(--color-border)',
  backgroundColor: selected ? 'var(--color-primary-light)' : 'var(--color-bg-card)',
  cursor: 'pointer',
  textAlign: 'center',
  fontSize: 'var(--text-sm)',
  fontWeight: selected ? 700 : 400,
  color: selected ? 'var(--color-primary)' : 'var(--color-text)',
  transition: 'border-color var(--transition-base), background-color var(--transition-base)',
  userSelect: 'none',
  lineHeight: 1.4,
  minWidth: 0,
});

const uploadAreaStyle: CSSProperties = {
  border: '2px dashed var(--color-border)',
  borderRadius: 'var(--radius-lg)',
  padding: 'var(--space-6)',
  textAlign: 'center',
  cursor: 'pointer',
  backgroundColor: 'var(--color-bg-secondary)',
  transition: 'border-color var(--transition-base)',
};

const iframeContainerStyle: CSSProperties = {
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-lg)',
  overflow: 'hidden',
  height: '480px',
  boxShadow: 'var(--shadow-md)',
  backgroundColor: 'var(--color-bg-secondary)',
};

const iframeStyle: CSSProperties = {
  width: '100%',
  height: '100%',
  border: 'none',
  display: 'block',
};

// ---------------------------------------------------------------------------
// Color field sub-component
// ---------------------------------------------------------------------------
interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
}

function ColorField({ label, value, onChange }: ColorFieldProps): JSX.Element {
  const handleHexChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const raw = e.target.value;
    // Allow free typing — only propagate when it looks like a valid hex
    if (/^#[0-9A-Fa-f]{0,6}$/.test(raw)) {
      onChange(raw.length === 7 ? raw : raw);
    }
  };

  const handleColorPickerChange = (e: ChangeEvent<HTMLInputElement>): void => {
    onChange(e.target.value);
  };

  return (
    <div>
      <p style={labelStyle}>{label}</p>
      <div style={colorRowStyle}>
        <div style={colorPreviewStyle(value)} aria-hidden="true" />
        <input
          type="color"
          value={value.length === 7 ? value : '#000000'}
          onChange={handleColorPickerChange}
          style={colorInputStyle}
          aria-label={`Selector de color para ${label}`}
          title={`Selector de color para ${label}`}
        />
        <input
          type="text"
          value={value}
          onChange={handleHexChange}
          placeholder="#000000"
          maxLength={7}
          style={hexInputStyle}
          aria-label={`Valor hexadecimal para ${label}`}
          spellCheck={false}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main ThemeEditor
// ---------------------------------------------------------------------------

// postMessage payload sent to the storefront iframe for live preview
interface ThemePreviewMessage {
  type: 'THEME_PREVIEW';
  theme: TenantTheme;
}

export function ThemeEditor({ tenantId, slug }: ThemeEditorProps): JSX.Element {
  const { theme: savedTheme, logoUrl: savedLogoUrl, updateTheme, updateLogo, isLoading } =
    useTenantTheme(tenantId);

  // Local draft state — starts from saved values
  const [draft, setDraft] = useState<TenantTheme>(DEFAULT_THEME);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync draft when remote data loads
  useEffect(() => {
    setDraft(savedTheme);
  }, [savedTheme]);

  useEffect(() => {
    setLogoPreview(savedLogoUrl);
  }, [savedLogoUrl]);

  // Send postMessage to iframe whenever draft changes
  const sendPreviewMessage = useCallback((theme: TenantTheme): void => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;

    const message: ThemePreviewMessage = { type: 'THEME_PREVIEW', theme };
    try {
      iframe.contentWindow.postMessage(message, window.location.origin);
    } catch {
      // Cross-origin guard — silently ignore
    }
  }, []);

  useEffect(() => {
    sendPreviewMessage(draft);
  }, [draft, sendPreviewMessage]);

  // Handle iframe load — send current draft immediately
  const handleIframeLoad = (): void => {
    sendPreviewMessage(draft);
  };

  // Color setters
  const setColor = (key: keyof Pick<TenantTheme, 'primary_color' | 'accent_color' | 'bg_color'>) =>
    (val: string): void => {
      setDraft((prev) => ({ ...prev, [key]: val }));
    };

  // Font setter
  const setFont = (font: ThemeFont): void => {
    setDraft((prev) => ({ ...prev, font }));
  };

  // Logo upload handler
  const handleLogoFile = async (file: File): Promise<void> => {
    const ext = file.name.split('.').pop() ?? 'png';
    const path = `${tenantId}/logo.${ext}`;

    setIsUploading(true);
    setSaveError(null);

    try {
      const { error: uploadError } = await supabase.storage
        .from('tenant-logos')
        .upload(path, file, { upsert: true, contentType: file.type });

      if (uploadError) {
        throw new Error(`Error al subir el logo: ${uploadError.message}`);
      }

      const { data: urlData } = supabase.storage.from('tenant-logos').getPublicUrl(path);
      const publicUrl = urlData.publicUrl;

      await updateLogo(publicUrl);
      setLogoPreview(publicUrl);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error desconocido al subir el logo';
      setSaveError(message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    if (file) {
      void handleLogoFile(file);
    }
  };

  // Save handler
  const handleSave = async (): Promise<void> => {
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      await updateTheme(draft);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error desconocido al guardar';
      setSaveError(message);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '300px',
        }}
      >
        <Spinner size="lg" label="Cargando configuración de tema…" />
      </div>
    );
  }

  const layoutStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'minmax(320px, 1fr) minmax(0, 2fr)',
    gap: 'var(--space-8)',
    alignItems: 'start',
  };

  const panelStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--color-border)',
    padding: 'var(--space-6)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-6)',
  };

  const dividerStyle: CSSProperties = {
    border: 'none',
    borderTop: '1px solid var(--color-border)',
    margin: 0,
  };

  const sectionTitleStyle: CSSProperties = {
    fontSize: 'var(--text-base)',
    fontWeight: 700,
    color: 'var(--color-text)',
    marginBottom: 'var(--space-3)',
    fontFamily: 'var(--font-heading)',
  };

  return (
    <div>
      <div style={layoutStyle}>
        {/* ── Left panel: controls ── */}
        <div style={panelStyle}>
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'var(--text-xl)',
              fontWeight: 700,
              color: 'var(--color-text)',
              margin: 0,
            }}
          >
            Personalización de tema
          </h2>

          <hr style={dividerStyle} />

          {/* Colors */}
          <section style={sectionStyle}>
            <p style={sectionTitleStyle}>Colores</p>
            <ColorField
              label="Color primario"
              value={draft.primary_color}
              onChange={setColor('primary_color')}
            />
            <ColorField
              label="Color de acento"
              value={draft.accent_color}
              onChange={setColor('accent_color')}
            />
            <ColorField
              label="Color de fondo"
              value={draft.bg_color}
              onChange={setColor('bg_color')}
            />
          </section>

          <hr style={dividerStyle} />

          {/* Font selector */}
          <section style={sectionStyle}>
            <p style={sectionTitleStyle}>Tipografía</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              {FONT_OPTIONS.map(({ value, label }) => (
                <label
                  key={value}
                  style={fontCardStyle(draft.font === value)}
                >
                  <input
                    type="radio"
                    name="font"
                    value={value}
                    checked={draft.font === value}
                    onChange={() => setFont(value)}
                    style={{ display: 'none' }}
                  />
                  <span style={{ fontFamily: `'${value}', system-ui, sans-serif` }}>
                    {label}
                  </span>
                </label>
              ))}
            </div>
          </section>

          <hr style={dividerStyle} />

          {/* Logo upload */}
          <section style={sectionStyle}>
            <p style={sectionTitleStyle}>Logotipo</p>

            {logoPreview && (
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 'var(--space-3)' }}>
                <img
                  src={logoPreview}
                  alt="Logotipo actual"
                  style={{
                    width: '80px',
                    height: '80px',
                    objectFit: 'contain',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)',
                    padding: 'var(--space-2)',
                    backgroundColor: 'var(--color-bg)',
                  }}
                />
              </div>
            )}

            <div
              style={uploadAreaStyle}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click(); }}
              role="button"
              tabIndex={0}
              aria-label="Subir logotipo"
            >
              {isUploading ? (
                <Spinner size="sm" label="Subiendo logotipo…" />
              ) : (
                <>
                  <p style={{ fontSize: 'var(--text-2xl)', marginBottom: 'var(--space-2)' }}>🖼️</p>
                  <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
                    Haz clic para subir tu logotipo
                  </p>
                  <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: 'var(--space-1)' }}>
                    JPG, PNG, WEBP o GIF · Máx. 2 MB
                  </p>
                </>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleFileInputChange}
              aria-label="Seleccionar archivo de logotipo"
            />
          </section>

          <hr style={dividerStyle} />

          {/* Save button + feedback */}
          {saveError && (
            <p
              role="alert"
              style={{
                color: 'var(--color-error)',
                fontSize: 'var(--text-sm)',
                backgroundColor: 'var(--color-error-light)',
                padding: 'var(--space-3)',
                borderRadius: 'var(--radius-md)',
              }}
            >
              {saveError}
            </p>
          )}

          {saveSuccess && (
            <p
              role="status"
              style={{
                color: 'var(--color-success)',
                fontSize: 'var(--text-sm)',
                backgroundColor: 'var(--color-success-light)',
                padding: 'var(--space-3)',
                borderRadius: 'var(--radius-md)',
              }}
            >
              ¡Cambios guardados correctamente!
            </p>
          )}

          <Button
            variant="primary"
            size="lg"
            isLoading={isSaving}
            onClick={() => void handleSave()}
            style={{ width: '100%' }}
          >
            Guardar cambios
          </Button>
        </div>

        {/* ── Right panel: live preview iframe ── */}
        <div>
          <p
            style={{
              fontFamily: 'var(--font-heading)',
              fontWeight: 700,
              fontSize: 'var(--text-lg)',
              color: 'var(--color-text)',
              marginBottom: 'var(--space-3)',
            }}
          >
            Vista previa en vivo
          </p>
          <div style={iframeContainerStyle}>
            <iframe
              ref={iframeRef}
              src={`/${slug}`}
              title="Vista previa de la tienda"
              style={iframeStyle}
              onLoad={handleIframeLoad}
            />
          </div>
          <p
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-muted)',
              marginTop: 'var(--space-2)',
              textAlign: 'center',
            }}
          >
            Los cambios de color se reflejan en tiempo real. Guarda para que los clientes vean los cambios.
          </p>
        </div>
      </div>
    </div>
  );
}
