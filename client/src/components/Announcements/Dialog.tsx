import { OGDialog, Button, OGDialogTemplate } from '@librechat/client';
import type { TAnnouncement } from 'librechat-data-provider';
import DialogMarkdown from '~/components/ui/DialogMarkdown';
import { useLocalize } from '~/hooks';

/** Like the terms modal, Escape and outside clicks do not close it: only the button does. */
const ignoreClose = () => undefined;

export default function AnnouncementDialog({
  announcement,
  onAcknowledge,
}: {
  announcement: TAnnouncement;
  onAcknowledge: (id: string) => void;
}) {
  const localize = useLocalize();
  const { id, title, content, buttonText } = announcement;

  return (
    <OGDialog open={true} onOpenChange={ignoreClose}>
      <OGDialogTemplate
        title={title}
        className="w-11/12 max-w-3xl sm:w-3/4 md:w-1/2 lg:w-2/5"
        showCloseButton={false}
        showCancelButton={false}
        main={<DialogMarkdown content={content} label={title} />}
        buttons={
          <Button variant="submit" onClick={() => onAcknowledge(id)}>
            {buttonText ?? localize('com_ui_announcement_acknowledge')}
          </Button>
        }
      />
    </OGDialog>
  );
}
