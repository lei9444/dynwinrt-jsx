import {
  computed,
  signal,
} from 'dynwinrt-jsx'
import {
  Orientation,
  SliderSnapsTo,
  TickPlacement,
} from '#winapp/bindings'
import {
  type AppContext,
  UI,
} from '../../gallery-ui'
import { Page, SampleCard } from '../../components/gallery-components'

export function SliderPage(context: AppContext) {
  const basicValue = signal(25)
  const rangeValue = signal(800)
  const minimum = signal(500)
  const maximum = signal(1000)
  const stepFrequency = signal(10)
  const smallChange = signal(10)
  const tickValue = signal(40)
  const verticalValue = signal(0)
  const snapToTicks = signal(true)

  const commitNumber = (
    next: number,
    current: { value: number },
    isValid: (value: number) => boolean,
    beforeCommit?: (value: number) => void,
  ) => {
    if (!Number.isFinite(next) || !isValid(next)) {
      return
    }
    beforeCommit?.(next)
    current.value = next
    context.model.recordInteraction()
  }

  const commitSlider = (
    value: { value: number },
    next: number,
  ) => {
    value.value = next
    context.model.recordInteraction()
  }

  return (
    <Page
      title="Slider"
      subtitle="Select values with ranges, steps, ticks, snapping, and orientation."
      automationId="SliderPageHeading"
      pageId="slider"
      model={context.model}
    >
      <SampleCard
        automationId="GalleryBasicInputSliderSample"
        title="Basic value"
        description="Controlled onValueChange keeps the signal synchronized without manual refs."
        code={`
const value = signal(25)
<UI.Slider
  value={value}
  minimum={0}
  maximum={100}
  onValueChange={(next) => { value.value = next }}
/>
        `}
      >
        <UI.StackPanel spacing={10}>
          <UI.Slider
            automationId="GalleryBasicInputSliderControl"
            header="Volume"
            value={basicValue}
            minimum={0}
            maximum={100}
            onValueChange={(next) => commitSlider(basicValue, next)}
          />
          <UI.TextBlock
            text={computed(
              () => `Value: ${Math.round(basicValue.value)}`,
            )}
          />
        </UI.StackPanel>
      </SampleCard>
      <SampleCard
        title="Range and step values"
        description="Minimum, Maximum, StepFrequency, and SmallChange can all update the same Slider at runtime."
        code={`
<UI.Slider
  value={rangeValue}
  minimum={minimum}
  maximum={maximum}
  stepFrequency={stepFrequency}
  smallChange={smallChange}
  onValueChange={(next) => { rangeValue.value = next }}
/>
        `}
      >
        <UI.StackPanel spacing={10}>
          <UI.Slider
            header="Control header"
            value={rangeValue}
            minimum={minimum}
            maximum={maximum}
            stepFrequency={stepFrequency}
            smallChange={smallChange}
            onValueChange={(next) => commitSlider(rangeValue, next)}
          />
          <UI.TextBlock
            text={computed(() => `Value: ${rangeValue.value}`)}
          />
          <UI.StackPanel spacing={8}>
            <UI.NumberBox
              header="Minimum"
              value={minimum}
              minWidth={160}
              onValueChange={(next) =>
                commitNumber(
                  next,
                  minimum,
                  (candidate) => candidate < maximum.value,
                  (candidate) => {
                    if (rangeValue.value < candidate) {
                      rangeValue.value = candidate
                    }
                  },
                )
              }
            />
            <UI.NumberBox
              header="Maximum"
              value={maximum}
              minWidth={160}
              onValueChange={(next) =>
                commitNumber(
                  next,
                  maximum,
                  (candidate) => candidate > minimum.value,
                  (candidate) => {
                    if (rangeValue.value > candidate) {
                      rangeValue.value = candidate
                    }
                  },
                )
              }
            />
            <UI.NumberBox
              header="StepFrequency"
              value={stepFrequency}
              minimum={1}
              minWidth={160}
              onValueChange={(next) =>
                commitNumber(
                  next,
                  stepFrequency,
                  (candidate) => candidate > 0,
                )
              }
            />
            <UI.NumberBox
              header="SmallChange"
              value={smallChange}
              minimum={1}
              minWidth={160}
              onValueChange={(next) =>
                commitNumber(
                  next,
                  smallChange,
                  (candidate) => candidate > 0,
                )
              }
            />
          </UI.StackPanel>
        </UI.StackPanel>
      </SampleCard>
      <SampleCard
        title="Ticks and snapping"
        description="TickFrequency, StepFrequency, and SnapsTo configure discrete values."
        code={`
<UI.Slider
  value={tickValue}
  tickFrequency={20}
  stepFrequency={10}
  tickPlacement={TickPlacement.Outside}
  snapsTo={SliderSnapsTo.Ticks}
  onValueChange={(next) => { tickValue.value = next }}
/>
        `}
      >
        <UI.StackPanel spacing={10}>
          <UI.Slider
            value={tickValue}
            minimum={0}
            maximum={100}
            tickFrequency={20}
            stepFrequency={10}
            tickPlacement={TickPlacement.Outside}
            snapsTo={computed(() =>
              snapToTicks.value
                ? SliderSnapsTo.Ticks
                : SliderSnapsTo.StepValues,
            )}
            onValueChange={(next) => commitSlider(tickValue, next)}
          />
          <UI.CheckBox
            isChecked={snapToTicks}
            onIsCheckedChange={(next) => {
              snapToTicks.value = next === true
            }}
          >
            Snap to ticks
          </UI.CheckBox>
          <UI.TextBlock
            text={computed(
              () =>
                `Value: ${tickValue.value}; snaps to ${
                  snapToTicks.value ? 'Ticks' : 'StepValues'
                }`,
            )}
          />
        </UI.StackPanel>
      </SampleCard>
      <SampleCard
        title="Vertical slider"
        description="Orientation changes the native track without changing the value model."
        code={`
<UI.Slider
  orientation={Orientation.Vertical}
  value={verticalValue}
  minimum={-50}
  maximum={50}
  tickFrequency={10}
  onValueChange={(next) => { verticalValue.value = next }}
/>
        `}
      >
        <UI.StackPanel spacing={10}>
          <UI.Slider
            automationName="Vertical slider"
            orientation={Orientation.Vertical}
            value={verticalValue}
            minimum={-50}
            maximum={50}
            tickFrequency={10}
            tickPlacement={TickPlacement.Outside}
            height={220}
            width={100}
            onValueChange={(next) => commitSlider(verticalValue, next)}
          />
          <UI.TextBlock
            text={computed(() => `Value: ${verticalValue.value}`)}
          />
        </UI.StackPanel>
      </SampleCard>
    </Page>
  )
}
