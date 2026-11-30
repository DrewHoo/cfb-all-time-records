// "Save image": the board's og card, handed to a reader on purpose, so a number posted as a picture still says where it
// came from. In the page's HTML it's a plain link to the image with `download`, so it works with no script and a reader of
// the text alone gets the address. With script, a tap shows the image over the page first: the finder's sheet (vaul) on a
// phone, a box in the middle on a desktop (Radix's dialog, the one vaul is built on). Under the image are "Save image",
// "Copy link" and the credit. Puttingupnumbers.com built the pattern first (its specs/shareable-images.spec.md).
import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Drawer } from 'vaul';
import { track } from '../lib/analytics.js';
import { FOOTBALL_CREDIT, FOOTBALL_ADDRESS } from '../lib/share.js';
import { PictureIcon, CloseIcon } from './Icons.jsx';

const BASE = import.meta.env.BASE_URL;

/** copies text where the browser will: the clipboard, else the old way through a selected box. False where neither works */
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const box = document.createElement('textarea');
  box.value = text;
  box.style.position = 'fixed';
  box.style.opacity = '0';
  document.body.append(box);
  box.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch {}
  box.remove();
  return copied;
}

/** saves a file the browser already holds, as a link that downloads does */
function download(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // after the browser has taken the address, which a click doesn't wait for
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/**
 * The button. `image` is `footballImage(q)` from share.js, `alt` the image in words, `from` where the button sits (`board`
 * in the dateline's icon row, `panel` in an open row), and `q` the state the image shows, sent with each count the way
 * `share` sends it. `inRow` draws it in the icon row's style, the icon and its words with no box.
 */
export function SaveImage({ image, alt, from, q, isMobile, inRow = false }) {
  const href = `${BASE}${image.path}`;
  const [open, setOpen] = useState(false);
  // the preview mounts on the first tap, so the prerender and the hydrate draw only the link
  const [opened, setOpened] = useState(false);
  const opener = useRef(null);
  const count = (step) => track('save image', { from, step, ...q });
  const show = (e) => {
    // a click that asks for a new tab or a download is the plain link's
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    opener.current = e.currentTarget;
    setOpened(true);
    setOpen(true);
    count('preview');
  };
  return (
    <>
      <a ref={opener} className={inRow ? 'save-image in-row' : 'save-image'} href={href} download={image.file} onClick={show} aria-haspopup="dialog">
        <PictureIcon />
        Save image
      </a>
      {opened && (
        <Preview open={open} onOpenChange={setOpen} href={href} file={image.file} alt={alt} isMobile={isMobile} opener={opener} count={count} />
      )}
    </>
  );
}

function Preview({ open, onOpenChange, href, file, alt, isMobile, opener, count }) {
  const saveButton = useRef(null);
  const [copied, setCopied] = useState('no');
  // the image as a file, for a phone's share sheet: read as the preview opens, since a share has to follow its tap at
  // once. The preview's own picture asks for the same address, so the browser's cache answers one of the two
  const held = useRef(null);
  useEffect(() => {
    if (!open) return;
    setCopied('no');
    let stale = false;
    fetch(href)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => { if (blob && !stale) held.current = new File([blob], file, { type: 'image/png' }); })
      .catch(() => {});
    return () => { stale = true; held.current = null; };
  }, [open, href, file]);

  // a phone's share sheet with the file where the browser takes one; anywhere else the link's own download, and where a
  // browser ignores `download` the image opens, as the plain link would
  const save = (e) => {
    count('save');
    const f = held.current;
    if (!f || !window.matchMedia('(pointer: coarse)').matches || !navigator.canShare?.({ files: [f] })) return;
    e.preventDefault();
    // a reader who shuts the sheet has changed their mind; any other refusal is a sheet that won't take the file
    navigator.share({ files: [f] }).catch((refused) => { if (refused?.name !== 'AbortError') download(f); });
  };
  // the page's own address with its state, never the image's
  const copyLink = async () => {
    count('copy link');
    setCopied((await copy(window.location.href)) ? 'yes' : 'failed');
  };
  // the keyboard's place goes to what the reader came to do, and back to the button that opened the preview
  const focus = {
    onOpenAutoFocus: (e) => { e.preventDefault(); saveButton.current?.focus({ preventScroll: true }); },
    onCloseAutoFocus: (e) => { e.preventDefault(); opener.current?.focus({ preventScroll: true }); },
  };

  const inside = (Title, Close) => (
    <>
      <Title className="sr-only">Save image</Title>
      <Close className="ico preview-x" aria-label="Close"><CloseIcon /></Close>
      <img className="preview-image" src={href} alt={alt} width={1200} height={630} draggable={false} />
      <div className="preview-actions">
        <a ref={saveButton} className="preview-button first" href={href} download={file} onClick={save}>Save image</a>
        <button type="button" className="preview-button second" onClick={copyLink}>
          {copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Couldn’t copy' : 'Copy link'}
        </button>
      </div>
      {/* the rule between the two phrases is drawn, never a character, so the space before it is what keeps them apart
          for a screen reader and in a copy of the text */}
      <p className="preview-credit">{`Source: ${FOOTBALL_CREDIT} `}<span className="rule" aria-hidden="true" /><span className="addr">{FOOTBALL_ADDRESS}</span></p>
    </>
  );

  // a phone gets the finder's sheet: it comes up and goes down on vaul's own curve, and a swipe down closes it
  if (isMobile) {
    return (
      <Drawer.Root open={open} onOpenChange={onOpenChange}>
        <Drawer.Portal>
          <Drawer.Overlay className="preview-dim" />
          <Drawer.Content className="preview" aria-describedby={undefined} {...focus}>
            {inside(Drawer.Title, Drawer.Close)}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="preview-dim" />
        <Dialog.Content className="preview box" aria-describedby={undefined} {...focus}>
          {inside(Dialog.Title, Dialog.Close)}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
