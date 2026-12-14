import { el } from './dom';

export interface ShareData {
  readonly title: string;
  readonly text: string;
  readonly url: string;
}

/**
 * Compartir: en el teléfono abre el menú nativo (WhatsApp, Instagram…); en el
 * computador, un pequeño menú con WhatsApp y "Copiar".
 */
export class ShareMenu {
  private menu: HTMLElement | null = null;

  open(anchor: HTMLElement, data: ShareData): void {
    if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      // El texto ya incluye el enlace: no se repite como `url`.
      navigator.share({ title: data.title, text: data.text }).catch(() => undefined);
      return;
    }
    this.close();
    const whatsapp = el('a', {
      className: 'share-menu__item',
      text: '💬 WhatsApp',
      attrs: {
        href: `https://wa.me/?text=${encodeURIComponent(data.text)}`,
        target: '_blank',
        rel: 'noopener',
      },
    });
    const copy = el('button', {
      className: 'share-menu__item',
      text: '🔗 Copiar texto y enlace',
      attrs: { type: 'button' },
    });
    copy.addEventListener('click', () => {
      navigator.clipboard
        .writeText(data.text)
        .then(() => {
          copy.textContent = '✅ ¡Copiado!';
          window.setTimeout(() => this.close(), 1200);
        })
        .catch(() => {
          copy.textContent = 'No se pudo copiar';
        });
    });
    this.menu = el('div', { className: 'share-menu', attrs: { role: 'menu' } }, [whatsapp, copy]);
    anchor.after(this.menu);
    const onOutside = (event: Event): void => {
      if (this.menu?.contains(event.target as Node) || event.target === anchor) return;
      this.close();
      document.removeEventListener('pointerdown', onOutside);
    };
    document.addEventListener('pointerdown', onOutside);
  }

  close(): void {
    this.menu?.remove();
    this.menu = null;
  }
}
