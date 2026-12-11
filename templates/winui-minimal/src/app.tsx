import {
  computed,
  createWinUIControls,
  runApp,
  signal,
  thickness,
} from 'dynwinrt-jsx'
import * as WinUIRuntime from '@microsoft/dynwinrt'
import * as WinUIBindings from '#winapp/bindings'

const UI = createWinUIControls(WinUIBindings, {
  runtime: WinUIRuntime,
})

function App(props: { readonly close: () => void }) {
  const count = signal(0)
  const countText = computed(() => `Count: ${count.value}`)

  return (
    <UI.StackPanel padding={thickness(24)} spacing={12}>
      <UI.TextBlock text={countText} fontSize={28} />
      <UI.Button
        automationId="IncrementButton"
        content="Increment"
        onClick={() => {
          count.value += 1
        }}
      />
      <UI.Button
        automationId="Close"
        content="Close"
        onClick={props.close}
      />
    </UI.StackPanel>
  )
}

void runApp({
  bindings: WinUIBindings,
  runtime: WinUIRuntime,
  controls: UI,
  title: 'dynwinrt-jsx minimal',
  root: ({ close }) => <App close={close} />,
})
