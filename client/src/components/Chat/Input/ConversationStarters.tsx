import { useMemo, useCallback, useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { EModelEndpoint } from 'librechat-data-provider';
import { ChatStarters } from '@librechat/chat/components';
import type { PointerEvent } from 'react';
import { useGetEndpointsQuery, useGetStartupConfig } from '~/data-provider';
import { getIconEndpoint, getEntity, getModelSpec } from '~/utils';
import { useChatContext, useAgentsMapContext } from '~/Providers';
import { curiousAtom } from '~/components/Mascot/state';
import { useSubmitMessage } from '~/hooks';

/** Whether the element the pointer is now over is one of the starters inside `container`. */
function isOverStarter(container: HTMLElement, target: EventTarget | null): boolean {
  return (
    target instanceof Element && container.contains(target) && target.closest('button') != null
  );
}

const ConversationStarters = () => {
  const { conversation } = useChatContext();
  const agentsMap = useAgentsMapContext();
  const { data: endpointsConfig } = useGetEndpointsQuery();
  const { data: startupConfig } = useGetStartupConfig();

  const endpointType = useMemo(() => {
    let ep = conversation?.endpoint ?? '';
    if (ep === EModelEndpoint.azureOpenAI) {
      ep = EModelEndpoint.openAI;
    }
    return getIconEndpoint({
      endpointsConfig,
      iconURL: conversation?.iconURL,
      endpoint: ep,
    });
  }, [conversation?.endpoint, conversation?.iconURL, endpointsConfig]);

  const { entity } = getEntity({
    endpoint: endpointType,
    agentsMap,
    agent_id: conversation?.agent_id,
  });

  const modelSpec = useMemo(
    () => getModelSpec({ specName: conversation?.spec, startupConfig }),
    [conversation?.spec, startupConfig],
  );

  const conversation_starters = useMemo(() => {
    if (entity?.conversation_starters?.length) {
      return entity.conversation_starters;
    }

    if (modelSpec?.conversation_starters?.length) {
      return modelSpec.conversation_starters;
    }

    return [];
  }, [entity, modelSpec]);

  const setCurious = useSetAtom(curiousAtom);
  useEffect(() => () => setCurious(false), [setCurious]);
  /* The mascot tilts its head while the pointer rests on a starter. Delegated from a
     box-less wrapper, so the package list keeps its own markup and layout. */
  const trackCurious = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const entered = event.type === 'pointerout' ? event.relatedTarget : event.target;
      setCurious(isOverStarter(event.currentTarget, entered));
    },
    [setCurious],
  );

  const { submitMessage } = useSubmitMessage();
  const sendConversationStarter = useCallback(
    (text: string) => submitMessage({ text }),
    [submitMessage],
  );

  return (
    <div className="contents" onPointerOver={trackCurious} onPointerOut={trackCurious}>
      <ChatStarters starters={conversation_starters} onSelect={sendConversationStarter} />
    </div>
  );
};

export default ConversationStarters;
