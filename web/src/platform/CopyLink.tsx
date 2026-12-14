import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Keep the deployment prefix, drop the teacher's query and projector state.
export function sharedLink(hash: string) {
  const url = new URL(location.href);
  url.search = "";
  url.hash = hash;
  return url.href;
}

export function CopyLink({
  address,
  label,
  className,
  showAddress = false,
}: {
  address: string;
  label: string;
  className: string;
  showAddress?: boolean;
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

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      report({ address, copied: true });
    } catch {
      // Clipboard access may be disabled, including on an HTTP classroom LAN.
      report({ address, copied: false });
    }
  }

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
      >
        {current?.copied ? "Ссылка скопирована" : "Скопировать ссылку"}
      </button>
    </>
  );
}
