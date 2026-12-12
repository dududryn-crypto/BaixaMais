"use client";

export function SelectAll({ formId }: { formId: string }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        className="size-4 accent-brand-500"
        onChange={(e) => {
          const form = document.getElementById(formId);
          form?.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((cb) => (cb.checked = e.currentTarget.checked));
        }}
      />
      Selecionar todos
    </label>
  );
}
