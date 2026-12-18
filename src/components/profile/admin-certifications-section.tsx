'use client';

import { useState } from 'react';
import { Chip, Input } from '@heroui/react';
import { PlusGlyph, SettingsBlock, TextAction } from '@/components/settings/blocks';
import { useCertifications } from '@/hooks/useCertifications';
import { DEFAULT_CERTIFICATIONS } from '@/lib/certificationsService';
import { FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import CrowdcadLoader from '@/components/ui/crowdcad-loader';

export default function AdminCertificationsSection() {
  const { certifications, loading, save } = useCertifications();
  const [newCert, setNewCert] = useState('');
  const [saving, setSaving] = useState(false);

  const handleDelete = async (cert: string) => {
    setSaving(true);
    try {
      await save(certifications.filter((c) => c !== cert));
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async () => {
    const trimmed = newCert.trim();
    if (!trimmed || certifications.includes(trimmed)) return;
    setSaving(true);
    try {
      await save([...certifications, trimmed]);
      setNewCert('');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      await save(DEFAULT_CERTIFICATIONS);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsBlock
      title="Certifications"
      description="Offered when adding team members to an event."
      action={
        <TextAction onClick={handleReset} disabled={loading || saving}>
          Reset to defaults
        </TextAction>
      }
    >

        {loading ? (
          <CrowdcadLoader className="h-6 w-6 text-accent" />
        ) : (
          <div className="flex flex-wrap items-center gap-2 py-3">
            {certifications.map((cert) => (
              <Chip
                key={cert}
                variant="flat"
                className="bg-accent/20 text-accent"
                onClose={() => handleDelete(cert)}
              >
                {cert}
              </Chip>
            ))}
            {certifications.length === 0 && (
              <p className="text-sm text-surface-light/50">No certifications configured.</p>
            )}
          </div>
        )}

        <div className="max-w-sm">
          <Input
            aria-label="Add certification"
            value={newCert}
            onChange={(e) => setNewCert(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Add a certification, then Enter"
            startContent={<PlusGlyph className="text-surface-faint" />}
            isDisabled={saving}
            classNames={FIELD_CLASSNAMES}
          />
        </div>
    </SettingsBlock>
  );
}
