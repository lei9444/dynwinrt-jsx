import {
  computed,
  signal,
} from 'dynwinrt-jsx'
import {
  type AppContext,
  UI,
} from '../../gallery-ui'
import { Page, SampleCard } from '../../components/gallery-components'

export function ToggleSwitchPage(context: AppContext) {
  const simpleOn = signal(false)
  const working = signal(true)

  const commit = (
    target: { value: boolean },
    next: boolean,
  ) => {
    target.value = next
    context.model.recordInteraction()
  }

  return (
    <Page
      title="ToggleSwitch"
      subtitle="Switch between two states with optional custom content."
      automationId="ToggleSwitchPageHeading"
      pageId="toggle-switch"
      model={context.model}
    >
      <SampleCard
        automationId="GalleryBasicInputToggleSwitchSample"
        title="Simple switch"
        description="Controlled onIsOnChange syncs user toggles without manual refs or echo loops."
        code={`
const isOn = signal(false)
<UI.ToggleSwitch
  isOn={isOn}
  onIsOnChange={(next) => { isOn.value = next }}
/>
        `}
      >
        <UI.StackPanel spacing={10}>
          <UI.ToggleSwitch
            automationId="GalleryBasicInputToggleSwitchControl"
            header="Notifications"
            isOn={simpleOn}
            onIsOnChange={(next) => commit(simpleOn, next)}
          />
          <UI.TextBlock
            text={computed(() =>
              simpleOn.value
                ? 'Notifications are on'
                : 'Notifications are off',
            )}
          />
        </UI.StackPanel>
      </SampleCard>
      <SampleCard
        title="Custom content and progress"
        description="OnContent and OffContent describe the state while ProgressRing follows the same signal."
        code={`
<UI.ToggleSwitch
  header="Toggle work"
  isOn={working}
  onContent="Working"
  offContent="Do work"
  onIsOnChange={(next) => { working.value = next }}
/>
<UI.ProgressRing isActive={working} width={32} />
        `}
      >
        <UI.StackPanel spacing={12}>
          <UI.ToggleSwitch
            header="Toggle work"
            isOn={working}
            onContent="Working"
            offContent="Do work"
            onIsOnChange={(next) => commit(working, next)}
          />
          <UI.ProgressRing
            isActive={working}
            isIndeterminate
            width={32}
            height={32}
          />
          <UI.TextBlock
            text={computed(() =>
              working.value ? 'Work in progress' : 'Work paused',
            )}
          />
        </UI.StackPanel>
      </SampleCard>
    </Page>
  )
}
