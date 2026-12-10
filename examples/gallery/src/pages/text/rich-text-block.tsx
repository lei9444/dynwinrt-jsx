import {
  computed,
  signal,
  thickness,
} from 'dynwinrt-jsx'
import {
  FontStyle,
  TextWrapping,
} from '#winapp/bindings'
import {
  type AppContext,
  UI,
} from '../../gallery-ui'
import { Page, SampleCard } from '../../components/gallery-components'

export function RichTextBlockPage(context: AppContext) {
  const limited = signal(false)

  return (
    <Page
      title="RichTextBlock"
      subtitle="Displays paragraphs containing independently formatted inline text."
      automationId="RichTextBlockPageHeading"
      pageId="rich-text-block"
      model={context.model}
    >
      <SampleCard
        automationId="GalleryRichTextBlockSample"
        title="Paragraphs and formatted runs"
        description="Explicit block and inline collection adapters own Paragraph and Run lifetimes."
        code={`
<UI.RichTextBlock>
  <UI.Paragraph>
    <UI.Run text="Rich text supports " />
    <UI.Run text="formatted runs" fontStyle={FontStyle.Italic} />
  </UI.Paragraph>
</UI.RichTextBlock>
        `}
        output={
          <UI.TextBlock
            automationId="GalleryRichTextBlockStatus"
            text={computed(() =>
              limited.value
                ? 'Maximum lines: 2'
                : 'Maximum lines: automatic',
            )}
          />
        }
        options={
          <UI.Button
            automationId="GalleryRichTextBlockLines"
            onClick={() => {
              limited.value = !limited.value
              context.model.recordInteraction()
            }}
          >
            Toggle line limit
          </UI.Button>
        }
      >
        <UI.RichTextBlock
          automationId="GalleryRichTextBlockControl"
          width={520}
          padding={thickness(20)}
          textWrapping={TextWrapping.Wrap}
          isTextSelectionEnabled
          maxLines={computed(() => limited.value ? 2 : 0)}
        >
          <UI.Paragraph fontSize={22}>
            <UI.Run text="RichTextBlock supports " />
            <UI.Run
              text="formatted text"
              fontStyle={FontStyle.Italic}
              fontWeight={{ weight: 700 }}
            />
            <UI.Run text=", selection, and multiple paragraphs." />
          </UI.Paragraph>
          <UI.Paragraph fontSize={18}>
            <UI.Run text="Each Paragraph owns an InlineCollection, while each Run remains a projected WinUI text element." />
          </UI.Paragraph>
        </UI.RichTextBlock>
      </SampleCard>
    </Page>
  )
}
