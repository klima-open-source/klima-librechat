import MarkdownLite from '~/components/Chat/Messages/Content/MarkdownLite';

/** The scrollable, focusable markdown body shared by the terms and announcement dialogs. */
export default function DialogMarkdown({
  content,
  label,
  fallback,
}: {
  content: string;
  label: string;
  fallback?: string;
}) {
  return (
    <section
      // A keyboard user can focus the body to scroll content longer than the dialog.
      tabIndex={0}
      className="max-h-[60vh] overflow-y-auto p-4"
      aria-label={label}
    >
      <div className="prose !text-text-primary w-full max-w-none">
        {content !== '' ? <MarkdownLite content={content} /> : <p>{fallback}</p>}
      </div>
    </section>
  );
}
