import { useMemo, useCallback, useState, useEffect, useRef } from 'react';
import { HatGlasses } from 'lucide-react';
import { easings } from '@react-spring/web';
import { EModelEndpoint, resolveLocalizedString } from 'librechat-data-provider';
import { BirthdayIcon, TooltipAnchor, SplitText, useRemScale } from '@librechat/client';
import type { ReactNode } from 'react';
import AgentContact, { resolveAgentContact } from '~/components/Agents/AgentContact';
import Description, { isHtmlDescription } from '~/components/ui/Description';
import { useGetEndpointsQuery, useGetStartupConfig } from '~/data-provider';
import { useLocalize, useAuthContext, useGreeting } from '~/hooks';
import { getIconEndpoint, getEntity, getModelSpec } from '~/utils';
import { useChatContext, useAgentsMapContext } from '~/Providers';
import { useChatSettings } from '~/Providers/ChatSettingsContext';
import { announceGreetingSettled } from './welcome';

const containerClassName =
  'relative flex h-full items-center justify-center rounded-full bg-presentation text-text-primary';

/** Stable references: fresh literals re-initialized SplitText's springs and
 * re-rendered every grapheme span on each Landing render. */
const greetingAnimationFrom = { opacity: 0, transform: 'translate3d(0,50px,0)' };
const greetingAnimationTo = { opacity: 1, transform: 'translate3d(0,0,0)' };

function getTextSizeClass(text: string | undefined | null) {
  if (!text) {
    return 'text-xl sm:text-2xl';
  }

  if (text.length < 56) {
    return 'text-2xl sm:text-4xl';
  }

  if (text.length < 70) {
    return 'text-xl sm:text-2xl';
  }

  return 'text-lg sm:text-base';
}

export default function Landing({
  centerFormOnLanding,
  mascot,
}: {
  centerFormOnLanding: boolean;
  /** Klima's mascot, drawn right above the greeting in place of the entity icon. */
  mascot?: ReactNode;
}) {
  const { conversation } = useChatContext();
  const agentsMap = useAgentsMapContext();
  const { data: startupConfig, isError: startupFailed } = useGetStartupConfig();
  const { data: endpointsConfig } = useGetEndpointsQuery();
  const { user } = useAuthContext();
  const localize = useLocalize();
  const remScale = useRemScale();
  const { isTemporary, lang } = useChatSettings();

  const [textHasMultipleLines, setTextHasMultipleLines] = useState(false);
  const [lineCount, setLineCount] = useState(1);
  const [contentHeight, setContentHeight] = useState(0);
  const contentRef = useRef<HTMLDivElement>(null);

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

  const { entity, isAgent } = getEntity({
    endpoint: endpointType,
    agentsMap,
    agent_id: conversation?.agent_id,
  });

  const modelSpec = useMemo(
    () => getModelSpec({ specName: conversation?.spec, startupConfig }),
    [conversation?.spec, startupConfig],
  );

  const brandedSpecLabel = modelSpec?.showOnLanding
    ? resolveLocalizedString(modelSpec.label, lang, modelSpec.name) || modelSpec.name
    : '';
  const brandedSpecDescription =
    modelSpec?.showOnLanding && modelSpec.description != null
      ? resolveLocalizedString(modelSpec.description, lang, '')
      : '';
  const isGreetingHeading = startupConfig?.interface?.landingHeading === 'greeting';
  /** `customWelcome` and `landingHeading` reach the client only with the authenticated startup
   * config, so the welcome waits for it instead of painting the defaults that answer replaces.
   * A failed request releases it, so the screen still greets. */
  const awaitingConfig = startupConfig == null && !startupFailed;
  /** The mascot stands in for the entity icon (the header selector already shows the entity), so
   * the icon slot holds only the temporary chat mark and the birthday badge. Greeting mode drops
   * the badge as well. */
  const showIcon =
    isTemporary ||
    (!awaitingConfig && !isGreetingHeading && startupConfig?.showBirthdayIcon === true);
  const name = isTemporary || isGreetingHeading ? '' : (entity?.name ?? brandedSpecLabel);
  const description = isTemporary
    ? localize('com_ui_temporary_description')
    : ((entity?.description || brandedSpecDescription || conversation?.greeting) ?? '');
  const descriptionIsHTML = isHtmlDescription(description);
  const selectedAgent =
    isAgent && conversation?.agent_id != null ? agentsMap?.[conversation.agent_id] : undefined;

  const customWelcome =
    typeof startupConfig?.interface?.customWelcome === 'string'
      ? startupConfig.interface.customWelcome
      : undefined;

  const scheduledGreeting = useGreeting(user?.name);

  /** The greeting animates a grapheme at a time; when the last one settles the
   * screen comes alive from that character (the composer takes focus, and a
   * welcome backdrop can answer) instead of the title simply stopping. Once per
   * visit: the title remounts when its text changes, such as an agent's name
   * arriving after the time-based greeting has settled, and the screen has
   * already come alive by then. */
  const settledAnnounced = useRef(false);
  const handleTitleSettled = useCallback(() => {
    if (settledAnnounced.current) {
      return;
    }
    const graphemes = contentRef.current?.querySelectorAll<HTMLElement>(
      '.split-parent .will-change-transform',
    );
    const lastGrapheme = graphemes?.[graphemes.length - 1];
    if (!lastGrapheme) {
      return;
    }
    settledAnnounced.current = true;
    const { left, top, width, height } = lastGrapheme.getBoundingClientRect();
    announceGreetingSettled(left + width / 2, top + height / 2);
  }, []);

  const handleLineCountChange = useCallback((count: number) => {
    setTextHasMultipleLines(count > 1);
    setLineCount(count);
  }, []);

  useEffect(() => {
    if (contentRef.current) {
      setContentHeight(contentRef.current.offsetHeight);
    }
  }, [lineCount, description, selectedAgent, remScale]);

  const getDynamicMargin = useMemo(() => {
    let margin = 'mb-0';

    if (lineCount > 2 || (description && description.length > 100)) {
      margin = 'mb-10';
    } else if (lineCount > 1 || (description && description.length > 0)) {
      margin = 'mb-6';
    } else if (textHasMultipleLines) {
      margin = 'mb-4';
    }

    if (contentHeight > 200) {
      margin = 'mb-16';
    } else if (contentHeight > 150) {
      margin = 'mb-12';
    }

    return margin;
  }, [lineCount, description, textHasMultipleLines, contentHeight]);

  const resolvedWelcome =
    customWelcome != null && user?.name
      ? customWelcome.replace(/{{user.name}}/g, user.name)
      : customWelcome;

  const defaultGreeting = awaitingConfig ? '' : scheduledGreeting;

  const greetingText = isTemporary
    ? localize('com_ui_temporary')
    : (resolvedWelcome ?? defaultGreeting);

  return (
    <div
      className={`flex h-full w-full transform-gpu flex-col items-center justify-center pb-16 transition-all duration-200 ${centerFormOnLanding ? 'max-h-full sm:max-h-0' : 'max-h-full'} ${getDynamicMargin}`}
    >
      <div ref={contentRef} className="relative flex flex-col items-center gap-0 p-2">
        {/* Right above the greeting, so it never covers it. `--w` is the dog's width; its glow
            reaches w/4 past each side, so the bottom margin clears the greeting and the width
            (about a third of the room below the header, ~vh/2 - 250px) keeps the glow below it.
            Hidden when even the smallest dog would not fit. */}
        {mascot && (
          <div className="absolute bottom-full left-1/2 mb-[calc(var(--w)/4_+_1rem)] w-[var(--w)] -translate-x-1/2 [--w:clamp(3rem,calc(33vh_-_165px),8rem)] [@media(max-height:40rem)]:hidden">
            {mascot}
          </div>
        )}
        <div
          className={`flex ${textHasMultipleLines ? 'flex-col' : 'flex-col md:flex-row'} items-center justify-center gap-2`}
        >
          {showIcon && (
            <div
              className={`relative size-10 justify-center ${textHasMultipleLines ? 'mb-2' : ''}`}
            >
              {isTemporary && (
                <div className="avatar-stroke size-full rounded-full dark:after:shadow-none">
                  <div className={containerClassName}>
                    <HatGlasses className="text-text-primary h-2/3 w-2/3" aria-hidden="true" />
                  </div>
                </div>
              )}
              {startupConfig?.showBirthdayIcon && (
                <TooltipAnchor
                  className="absolute inset-e-2 bottom-[1.6875rem]"
                  description={localize('com_ui_happy_birthday')}
                  aria-label={localize('com_ui_happy_birthday')}
                >
                  <BirthdayIcon />
                </TooltipAnchor>
              )}
            </div>
          )}
          {name ? (
            <div className="flex flex-col items-center gap-0 p-2">
              <SplitText
                key={`split-text-${name}`}
                text={name}
                className={`${getTextSizeClass(name)} text-text-primary font-medium`}
                delay={50}
                textAlign="center"
                animationFrom={greetingAnimationFrom}
                animationTo={greetingAnimationTo}
                easing={easings.easeOutCubic}
                threshold={0}
                rootMargin="0px"
                onLineCountChange={handleLineCountChange}
                onLetterAnimationComplete={handleTitleSettled}
              />
            </div>
          ) : (
            <SplitText
              key={`split-text-${greetingText}${user?.name ? '-user' : ''}`}
              text={greetingText}
              className={`${getTextSizeClass(greetingText)} text-text-primary font-medium`}
              delay={50}
              textAlign="center"
              animationFrom={greetingAnimationFrom}
              animationTo={greetingAnimationTo}
              easing={easings.easeOutCubic}
              threshold={0}
              rootMargin="0px"
              onLineCountChange={handleLineCountChange}
              onLetterAnimationComplete={handleTitleSettled}
            />
          )}
        </div>
        <Description
          allowMedia
          description={description}
          className={
            descriptionIsHTML
              ? 'animate-fadeIn text-text-primary mt-4 flex max-w-md items-center justify-center gap-2 text-center text-sm font-normal [&_img]:inline-block [&_img]:h-4 [&_img]:w-4'
              : `animate-fadeIn mt-4 max-w-md text-center text-sm font-normal ${isTemporary ? 'text-text-secondary' : 'text-text-primary'}`
          }
        />
        {!isTemporary && resolveAgentContact(selectedAgent) != null && (
          <AgentContact
            agent={selectedAgent}
            className="animate-fadeIn mt-2 max-w-md justify-center text-center text-sm"
          />
        )}
      </div>
    </div>
  );
}
