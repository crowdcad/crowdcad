'use client';

import { useEffect, useState } from 'react';
import { Switch } from '@heroui/react';
import { Segmented, SettingRow, SettingsBlock } from '@/components/settings/blocks';
import { THEME_OPTIONS, useThemePref } from '@/lib/theme';
import { useAdmin } from '@/hooks/useAdmin';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSurgeFlashing } from '@/hooks/useSurgeFlashing';
import { getUiStyle, setUiStyle } from '@/lib/uiStyle';
import LanguageSection from './language-section';

// Admin-only: switches this browser between the condensed and classic UI
// styles (src/lib/uiStyle.ts). Everyone else gets the build default.
function UiStyleRow() {
  const [condensed, setCondensed] = useState(true);
  useEffect(() => setCondensed(getUiStyle() === 'condensed'), []);
  return (
    <SettingRow label="Condensed UI" hint="Sharp corners, tighter spacing and the condensed font. Turn off for the classic rounded look. Applies to this browser.">
      <Switch
        isSelected={condensed}
        onValueChange={(on) => {
          setUiStyle(on ? 'condensed' : 'classic');
          setCondensed(on);
        }}
        aria-label="Condensed UI"
        classNames={{ wrapper: 'group-data-[selected=true]:bg-accent' }}
      />
    </SettingRow>
  );
}

export default function PreferencesSection() {
  const { enabled, setEnabled } = useReducedMotion();
  const { flashingDisabled, setFlashingDisabled } = useSurgeFlashing();
  const { isAdmin } = useAdmin();
  const [theme, setTheme] = useThemePref();

  return (
    <div className="w-full space-y-12">
      <SettingsBlock title="Preferences">
          <SettingRow label="Theme" hint="System follows your device's light or dark setting. Applies to this browser.">
            <Segmented label="Theme" value={theme} options={THEME_OPTIONS} onChange={setTheme} />
          </SettingRow>
          <SettingRow label="Reduce motion" hint="Minimize animations and transitions throughout the app.">
            {/* Switch defaults to color="primary", which this dark theme
                repurposes into a near-black grey (see #49); override the
                selected-track background with the actual accent blue. */}
            <Switch
              isSelected={enabled}
              onValueChange={setEnabled}
              aria-label="Reduce motion"
              classNames={{ wrapper: 'group-data-[selected=true]:bg-accent' }}
            />
          </SettingRow>
          <SettingRow label="Flash surge alerts" hint="Blink the Surge button and overdue Pending calls. When off, they stay solid orange.">
            <Switch
              isSelected={!flashingDisabled}
              onValueChange={(on) => setFlashingDisabled(!on)}
              aria-label="Flash surge alerts"
              classNames={{ wrapper: 'group-data-[selected=true]:bg-accent' }}
            />
          </SettingRow>
          {isAdmin && <UiStyleRow />}
      </SettingsBlock>

      <LanguageSection />
    </div>
  );
}
