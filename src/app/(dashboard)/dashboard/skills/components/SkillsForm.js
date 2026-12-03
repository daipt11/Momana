"use client";

import { useId } from "react";
import { Button, Modal } from "@/shared/components";

export default function SkillsForm({ title, onClose, onSubmit, children, loading, submitText, disabled }) {
  const formId = useId();
  return (
    <Modal
      isOpen
      title={title}
      onClose={() => { if (!loading) onClose(); }}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button type="submit" form={formId} loading={loading} disabled={disabled}>{submitText}</Button>
        </>
      }
    >
      <form id={formId} className="flex flex-col gap-4" onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && !loading) onSubmit();
      }}>
        {children}
      </form>
    </Modal>
  );
}
