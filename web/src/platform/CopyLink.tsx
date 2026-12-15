import { Mark } from "./Mark";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Keep the deployment prefix, drop the teacher's query and projector state.
export function sharedLink(hash: string, base?: string) {
  const url = new URL(base || location.href);
  url.search = "";
  url.hash = hash;
  return url.href;
}

export async function copyText(
  button: HTMLButtonElement,
  address: string,
): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(address);
      return true;
    }
  } catch {
    /* HTTP and restricted embeds may not have a Clipboard API. */
  }
  // A native modal makes everything outside it inert. Select the temporary
  // field inside the dialog so legacy copy also works on a classroom LAN.
  const temp = document.createElement("textarea");
  temp.value = address;
  temp.readOnly = true;
  temp.tabIndex = -1;
  temp.style.cssText =
    "position:fixed;inset:0 auto auto 0;width:1px;height:1px;opacity:0;padding:0;border:0;font-size:16px";
  let copied = false;
  try {
    (button.closest("dialog") ?? document.body).append(temp);
    temp.focus({ preventScroll: true });
    temp.select();
    temp.setSelectionRange(0, address.length);
    copied = document.execCommand("copy") === true;
  } catch {
    /* fall back to a visible, selected field */
  } finally {
    temp.remove();
    button.focus({ preventScroll: true });
  }
  return copied;
}

export function CopyLink({
  address,
  label,
  className,
  showAddress = false,
  compact = false,
}: {
  address: string;
  label: string;
  className: string;
  showAddress?: boolean;
  compact?: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [result, report] = useState<{ address: string; copied: boolean }>();
  const current = result?.address === address ? result : undefined;
  const manual = current?.copied === false;

  useLayoutEffect(() => {
    if (manual) {
      field.current?.focus();
      field.current?.select();
    }
  }, [manual, current]);
  useEffect(() => {
    if (!current?.copied) return;
    const timer = setTimeout(() => report(undefined), 3000);
    return () => clearTimeout(timer);
  }, [current]);

  async function copy(event: React.MouseEvent<HTMLButtonElement>) {
    report({ address, copied: await copyText(event.currentTarget, address) });
  }

  const title = current?.copied ? "Ссылка скопирована" : "Скопировать ссылку";
  return (
    <>
      {(showAddress || manual) && (
        <div className="copy-link-field">
          {manual && (
            <small role="status">Скопируйте выделенную ссылку вручную.</small>
          )}
          <input
            ref={field}
            className="search-field room-share-address"
            aria-label={label}
            readOnly
            value={address}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}
      <button
        className={className}
        type="button"
        onClick={copy}
        aria-live="polite"
        title={title}
        aria-label={title}
      >
        <Mark name={current?.copied ? "check" : "copy"} />
        {!compact && title}
      </button>
    </>
  );
}
