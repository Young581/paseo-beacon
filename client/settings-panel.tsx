import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  Icon,
  Loading,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { parseCustomModelPrices } from "../shared/pricing";
import type { AlertScenario } from "../shared/types";
import { useBeaconActions, useBeaconSettings } from "./use-beacon";

const VOLUME_STEPS = [0, 25, 50, 75, 100] as const;

type SoundFieldKey =
  | "soundFile"
  | "soundFileOnDone"
  | "soundFileOnQuestion"
  | "soundFileOnApproval"
  | "soundFileOnFailed";

interface SoundPathRowProps {
  label: string;
  scenario: AlertScenario;
  savedValue: string;
  placeholder: string;
  hint: string;
  theme: PluginSurfaceProps["theme"];
  strings: ReturnType<typeof useBeaconSettings>["strings"];
  onSave: (nextPath: string) => Promise<void>;
  onPreview: (scenario: AlertScenario) => Promise<void>;
  onValidate: (path: string) => Promise<{ valid: boolean; error: string | null }>;
}

function SoundPathRow({
  label,
  scenario,
  savedValue,
  placeholder,
  hint,
  theme,
  strings,
  onSave,
  onPreview,
  onValidate,
}: SoundPathRowProps) {
  const [draft, setDraft] = useState(savedValue);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDraft(savedValue);
    setError(null);
  }, [savedValue]);

  const handleSave = async () => {
    setBusy(true);
    try {
      const trimmed = draft.trim();
      if (trimmed) {
        const res = await onValidate(trimmed);
        if (!res.valid) {
          setError(res.error ?? "Invalid audio path");
          return;
        }
      }
      setError(null);
      await onSave(trimmed);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      setDraft("");
      setError(null);
      await onSave("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <SettingsInput
        key={`${scenario}:${savedValue}`}
        label={label}
        hint={hint}
        error={error}
        initialValue={savedValue}
        placeholder={placeholder}
        onChangeText={setDraft}
      />
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
          paddingHorizontal: 14,
          paddingBottom: 12,
        }}
      >
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleSave()}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 6,
            backgroundColor: theme.colors.accent,
            opacity: busy ? 0.6 : 1,
          }}
        >
          <Text
            style={{
              color: theme.colors.accentForeground,
              fontSize: theme.fontSize?.sm ?? 12,
              fontWeight: "600",
            }}
          >
            {strings.savePath}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void onPreview(scenario)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 6,
            backgroundColor: theme.colors.surface2,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Icon name="Play" size={12} color={theme.colors.foreground} />
          <Text
            style={{
              color: theme.colors.foreground,
              fontSize: theme.fontSize?.sm ?? 12,
              fontWeight: "500",
            }}
          >
            {strings.previewSound}
          </Text>
        </Pressable>

        {savedValue ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void handleReset()}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 6,
              backgroundColor: theme.colors.surface2,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: theme.fontSize?.sm ?? 12,
              }}
            >
              {strings.resetPath}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function BeaconSettingsPanel({ theme, host }: PluginSurfaceProps) {
  const toast = useToast();
  const { settingsState, settings, strings, patchSettings } = useBeaconSettings();
  const { syncMutation, markReadMutation, deleteMutation, testAlertMutation, previewSound, validateSound } =
    useBeaconActions(host.id);

  const [pricesDraft, setPricesDraft] = useState(settings.modelPricesJson);
  const [pricesError, setPricesError] = useState<string | null>(null);
  const [pendingDangerAction, setPendingDangerAction] = useState<"clearAll" | "resetSettings" | null>(
    null,
  );

  useEffect(() => {
    if (!pendingDangerAction) return;
    const timer = setTimeout(() => setPendingDangerAction(null), 4_000);
    return () => clearTimeout(timer);
  }, [pendingDangerAction]);

  useEffect(() => {
    setPricesDraft(settings.modelPricesJson);
    setPricesError(null);
  }, [settings.modelPricesJson]);

  if (settingsState.status === "loading") {
    return <Loading />;
  }

  const updateField = async (patch: Parameters<typeof patchSettings>[0]) => {
    const ok = await patchSettings(patch);
    if (ok) {
      toast.show(strings.savedToast, { variant: "success", durationMs: 1600 });
    } else if (settingsState.saveError) {
      toast.error(settingsState.saveError);
    }
  };

  const handlePreview = async (scenario: AlertScenario) => {
    try {
      const res = await previewSound(scenario);
      if (res.warning) {
        toast.show(res.warning, { variant: "warning", durationMs: 3200 });
      } else {
        toast.show(strings.soundPlayedToast, { variant: "info", durationMs: 1600 });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSaveSoundField = async (field: SoundFieldKey, nextPath: string) => {
    await updateField({ [field]: nextPath });
  };

  const handleSavePrices = async () => {
    const parsed = parseCustomModelPrices(pricesDraft);
    if (parsed.error) {
      setPricesError(parsed.error);
      return;
    }
    setPricesError(null);
    await updateField({ modelPricesJson: pricesDraft.trim() || "{}" });
  };

  const handleTest = async (scenario: AlertScenario) => {
    try {
      const result = await testAlertMutation.mutateAsync({
        scenario,
        withNotification: true,
        withSound: true,
      });
      if (!result.ok && result.error) {
        toast.error(result.error);
      } else if (!settings.inAppToastEnabled) {
        toast.show(`${strings.scenarioLabels[scenario]} (${result.notificationStatus})`, {
          variant: "info",
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <View style={{ gap: 20 }}>
      {settingsState.status === "invalid" ? (
        <View
          style={{
            padding: 12,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.statusDanger,
            gap: 8,
          }}
        >
          <Text style={{ color: theme.colors.statusDanger, fontSize: theme.fontSize?.base ?? 14 }}>
            {settingsState.error}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void settingsState.reset()}
            style={{
              alignSelf: "flex-start",
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 6,
              backgroundColor: theme.colors.statusDanger,
            }}
          >
            <Text style={{ color: theme.colors.accentForeground, fontSize: theme.fontSize?.sm ?? 12 }}>
              {strings.resetSettings}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <SettingsSection title={strings.sectionAlerts}>
        <SettingsCard>
          <SettingsSelect
            label={strings.languageLabel}
            hint={strings.languageHint}
            value={settings.language}
            options={[
              { value: "auto", label: strings.languageAuto },
              { value: "zh-CN", label: strings.languageZh },
              { value: "en", label: strings.languageEn },
            ]}
            onValueChange={(language) => void updateField({ language })}
          />
          <SettingsSwitch
            label={strings.pausedLabel}
            hint={strings.pausedHint}
            value={settings.paused}
            onValueChange={(paused) => void updateField({ paused })}
          />
          <SettingsSwitch
            label={strings.notificationsEnabledLabel}
            hint={strings.notificationsEnabledHint}
            value={settings.notificationsEnabled}
            onValueChange={(notificationsEnabled) => void updateField({ notificationsEnabled })}
          />
          <SettingsSwitch
            label={strings.inAppToastEnabledLabel}
            hint={strings.inAppToastEnabledHint}
            value={settings.inAppToastEnabled}
            onValueChange={(inAppToastEnabled) => void updateField({ inAppToastEnabled })}
          />
          <SettingsSwitch
            label={strings.notifyOnDoneLabel}
            value={settings.notifyOnDone}
            disabled={!settings.notificationsEnabled && !settings.inAppToastEnabled}
            onValueChange={(notifyOnDone) => void updateField({ notifyOnDone })}
          />
          <SettingsSwitch
            label={strings.notifyOnApprovalLabel}
            value={settings.notifyOnApproval}
            disabled={!settings.notificationsEnabled && !settings.inAppToastEnabled}
            onValueChange={(notifyOnApproval) => void updateField({ notifyOnApproval })}
          />
          <SettingsSwitch
            label={strings.notifyOnQuestionLabel}
            value={settings.notifyOnQuestion}
            disabled={!settings.notificationsEnabled && !settings.inAppToastEnabled}
            onValueChange={(notifyOnQuestion) => void updateField({ notifyOnQuestion })}
          />
          <SettingsSwitch
            label={strings.notifyOnFailedLabel}
            value={settings.notifyOnFailed}
            disabled={!settings.notificationsEnabled && !settings.inAppToastEnabled}
            onValueChange={(notifyOnFailed) => void updateField({ notifyOnFailed })}
          />
          <SettingsSwitch
            label={strings.includeBackgroundLabel}
            hint={strings.includeBackgroundHint}
            value={settings.includeBackgroundAgents}
            onValueChange={(includeBackgroundAgents) => void updateField({ includeBackgroundAgents })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={strings.sectionSound}>
        <SettingsCard>
          <SettingsSwitch
            label={strings.soundEnabledLabel}
            hint={strings.soundEnabledHint}
            value={settings.soundEnabled}
            onValueChange={(soundEnabled) => void updateField({ soundEnabled })}
          />
          <SettingsSwitch
            label={strings.soundOnDoneLabel}
            value={settings.soundOnDone}
            disabled={!settings.soundEnabled}
            onValueChange={(soundOnDone) => void updateField({ soundOnDone })}
          />
          <SettingsSwitch
            label={strings.soundOnApprovalLabel}
            value={settings.soundOnApproval}
            disabled={!settings.soundEnabled}
            onValueChange={(soundOnApproval) => void updateField({ soundOnApproval })}
          />
          <SettingsSwitch
            label={strings.soundOnQuestionLabel}
            value={settings.soundOnQuestion}
            disabled={!settings.soundEnabled}
            onValueChange={(soundOnQuestion) => void updateField({ soundOnQuestion })}
          />
          <SettingsSwitch
            label={strings.soundOnFailedLabel}
            value={settings.soundOnFailed}
            disabled={!settings.soundEnabled}
            onValueChange={(soundOnFailed) => void updateField({ soundOnFailed })}
          />

          <SettingsRow
            label={`${strings.soundVolumeLabel}: ${settings.soundVolume}%`}
            hint={strings.soundVolumeHint}
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {VOLUME_STEPS.map((vol) => {
                const active = settings.soundVolume === vol;
                return (
                  <Pressable
                    key={vol}
                    accessibilityRole="button"
                    onPress={() => void updateField({ soundVolume: vol })}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 6,
                      backgroundColor: active ? theme.colors.accent : theme.colors.surface2,
                      borderWidth: 1,
                      borderColor: active ? theme.colors.accent : theme.colors.border,
                    }}
                  >
                    <Text
                      style={{
                        color: active ? theme.colors.accentForeground : theme.colors.foreground,
                        fontSize: theme.fontSize?.sm ?? 12,
                        fontWeight: active ? "600" : "400",
                      }}
                    >
                      {vol}%
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </SettingsRow>

          <SoundPathRow
            label={strings.soundFileCommonLabel}
            scenario="test"
            savedValue={settings.soundFile}
            placeholder={strings.soundFilePlaceholder}
            hint={settings.soundFile ? settings.soundFile : strings.soundBuiltin}
            theme={theme}
            strings={strings}
            onSave={(val) => handleSaveSoundField("soundFile", val)}
            onPreview={handlePreview}
            onValidate={(p) => validateSound({ path: p })}
          />
          <SoundPathRow
            label={strings.soundFileDoneLabel}
            scenario="done"
            savedValue={settings.soundFileOnDone}
            placeholder={strings.soundFilePlaceholder}
            hint={settings.soundFileOnDone || strings.soundFollowCommon}
            theme={theme}
            strings={strings}
            onSave={(val) => handleSaveSoundField("soundFileOnDone", val)}
            onPreview={handlePreview}
            onValidate={(p) => validateSound({ path: p })}
          />
          <SoundPathRow
            label={strings.soundFileApprovalLabel}
            scenario="approval"
            savedValue={settings.soundFileOnApproval}
            placeholder={strings.soundFilePlaceholder}
            hint={settings.soundFileOnApproval || strings.soundFollowCommon}
            theme={theme}
            strings={strings}
            onSave={(val) => handleSaveSoundField("soundFileOnApproval", val)}
            onPreview={handlePreview}
            onValidate={(p) => validateSound({ path: p })}
          />
          <SoundPathRow
            label={strings.soundFileQuestionLabel}
            scenario="question"
            savedValue={settings.soundFileOnQuestion}
            placeholder={strings.soundFilePlaceholder}
            hint={settings.soundFileOnQuestion || strings.soundFollowCommon}
            theme={theme}
            strings={strings}
            onSave={(val) => handleSaveSoundField("soundFileOnQuestion", val)}
            onPreview={handlePreview}
            onValidate={(p) => validateSound({ path: p })}
          />
          <SoundPathRow
            label={strings.soundFileFailedLabel}
            scenario="failed"
            savedValue={settings.soundFileOnFailed}
            placeholder={strings.soundFilePlaceholder}
            hint={settings.soundFileOnFailed || strings.soundFollowCommon}
            theme={theme}
            strings={strings}
            onSave={(val) => handleSaveSoundField("soundFileOnFailed", val)}
            onPreview={handlePreview}
            onValidate={(p) => validateSound({ path: p })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={strings.sectionUsage}>
        <SettingsCard>
          <SettingsSwitch
            label={strings.usageAutoRefreshLabel}
            hint={strings.usageAutoRefreshHint}
            value={settings.usageAutoRefresh}
            onValueChange={(usageAutoRefresh) => void updateField({ usageAutoRefresh })}
          />
          <SettingsSelect
            label={strings.usageIntervalLabel}
            value={String(settings.usageRefreshIntervalMin)}
            disabled={!settings.usageAutoRefresh}
            options={[
              { value: "1", label: "1 min" },
              { value: "2", label: "2 min" },
              { value: "5", label: "5 min" },
              { value: "10", label: "10 min" },
              { value: "15", label: "15 min" },
              { value: "30", label: "30 min" },
            ]}
            onValueChange={(val) => {
              const num = Number(val);
              if (Number.isInteger(num) && num >= 1 && num <= 60) {
                void updateField({ usageRefreshIntervalMin: num });
              }
            }}
          />
          <SettingsSwitch
            label={strings.usageAfterTurnLabel}
            hint={strings.usageAfterTurnHint}
            value={settings.usageRefreshAfterTurn}
            onValueChange={(usageRefreshAfterTurn) => void updateField({ usageRefreshAfterTurn })}
          />
          <SettingsSwitch
            label={strings.usageIncludeRemoteLabel}
            hint={strings.usageIncludeRemoteHint}
            value={settings.usageIncludeRemoteHosts}
            onValueChange={(usageIncludeRemoteHosts) =>
              void updateField({ usageIncludeRemoteHosts })
            }
          />
          <SettingsSwitch
            label={strings.usageShowInSidebarLabel}
            hint={strings.usageShowInSidebarHint}
            value={settings.usageShowInSidebar}
            onValueChange={(usageShowInSidebar) => void updateField({ usageShowInSidebar })}
          />
          <SettingsSwitch
            label={strings.usageShowUnavailableLabel}
            value={settings.usageShowUnavailable}
            onValueChange={(usageShowUnavailable) => void updateField({ usageShowUnavailable })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={strings.sectionPricing}>
        <SettingsCard>
          <SettingsSelect
            label={strings.pricingContextLabel}
            value={settings.pricingContext}
            options={[
              { value: "short", label: strings.pricingContextShort },
              { value: "long", label: strings.pricingContextLong },
            ]}
            onValueChange={(pricingContext) => void updateField({ pricingContext })}
          />
          <SettingsSelect
            label={strings.pricingTierLabel}
            value={settings.pricingTier}
            options={[
              { value: "auto", label: "Auto" },
              { value: "standard", label: "Standard (1x)" },
              { value: "priority", label: "Priority / Fast (2x)" },
              { value: "ultrafast", label: "Ultrafast (6x)" },
              { value: "batch", label: "Batch / Flex (0.5x)" },
            ]}
            onValueChange={(pricingTier) => void updateField({ pricingTier })}
          />
          <View style={{ gap: 8 }}>
            <SettingsInput
              key={settings.modelPricesJson}
              label={strings.modelPricesLabel}
              hint={strings.modelPricesHint}
              error={pricesError}
              initialValue={settings.modelPricesJson}
              placeholder='{"my-model":{"input":2,"cachedInput":0.2,"output":10}}'
              onChangeText={setPricesDraft}
            />
            <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSavePrices()}
                style={{
                  alignSelf: "flex-start",
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 6,
                  backgroundColor: theme.colors.accent,
                }}
              >
                <Text
                  style={{
                    color: theme.colors.accentForeground,
                    fontSize: theme.fontSize?.sm ?? 12,
                    fontWeight: "600",
                  }}
                >
                  {strings.savePrices}
                </Text>
              </Pressable>
            </View>
          </View>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={strings.sectionTesting}>
        <SettingsCard>
          <SettingsAction
            label={strings.testDoneAlert}
            actionLabel={strings.previewSound}
            disabled={testAlertMutation.isPending}
            onPress={() => void handleTest("done")}
          />
          <SettingsAction
            label={strings.testApprovalAlert}
            actionLabel={strings.previewSound}
            disabled={testAlertMutation.isPending}
            onPress={() => void handleTest("approval")}
          />
          <SettingsAction
            label={strings.testQuestionAlert}
            actionLabel={strings.previewSound}
            disabled={testAlertMutation.isPending}
            onPress={() => void handleTest("question")}
          />
          <SettingsAction
            label={strings.testFailedAlert}
            actionLabel={strings.previewSound}
            disabled={testAlertMutation.isPending}
            onPress={() => void handleTest("failed")}
          />
          <SettingsAction
            label={strings.syncNow}
            actionLabel={strings.syncNow}
            disabled={syncMutation.isPending}
            onPress={() => {
              syncMutation.mutate(undefined, {
                onSuccess: () => toast.show(strings.syncedToast, { variant: "success" }),
              });
            }}
          />
          <SettingsAction
            label={strings.markAllRead}
            actionLabel={strings.markAllRead}
            disabled={markReadMutation.isPending}
            onPress={() => {
              markReadMutation.mutate(
                { all: true },
                { onSuccess: () => toast.show(strings.savedToast, { variant: "success" }) },
              );
            }}
          />
          <SettingsAction
            label={strings.clearReadHistory}
            actionLabel={strings.clearReadHistory}
            disabled={deleteMutation.isPending}
            onPress={() => {
              deleteMutation.mutate(
                { clearRead: true },
                { onSuccess: () => toast.show(strings.clearedToast, { variant: "info" }) },
              );
            }}
          />
          <SettingsAction
            label={strings.clearAllHistory}
            actionLabel={
              pendingDangerAction === "clearAll"
                ? strings.confirmActionAgain
                : strings.clearAllHistory
            }
            disabled={deleteMutation.isPending}
            onPress={() => {
              if (pendingDangerAction !== "clearAll") {
                setPendingDangerAction("clearAll");
                return;
              }
              setPendingDangerAction(null);
              deleteMutation.mutate(
                { clearAll: true },
                { onSuccess: () => toast.show(strings.clearedToast, { variant: "warning" }) },
              );
            }}
          />
          <SettingsAction
            label={strings.resetSettings}
            actionLabel={
              pendingDangerAction === "resetSettings"
                ? strings.confirmActionAgain
                : strings.resetSettings
            }
            onPress={() => {
              if (pendingDangerAction !== "resetSettings") {
                setPendingDangerAction("resetSettings");
                return;
              }
              setPendingDangerAction(null);
              void settingsState.reset().then((ok) => {
                if (ok) toast.show(strings.savedToast, { variant: "success" });
              });
            }}
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
