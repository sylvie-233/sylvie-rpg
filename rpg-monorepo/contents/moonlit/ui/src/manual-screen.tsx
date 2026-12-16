import { HelpPanel } from '@sylvie/rpg-react';
import type { CustomScreenProps } from './custom-screen';
import { registerCustomScreen } from './custom-screen';
import { MANUAL_SECTIONS, MANUAL_SUBTITLE, MANUAL_TITLE } from './manual-content';

function ManualCustomScreen({ controller }: CustomScreenProps) {
  return (
    <HelpPanel
      title={MANUAL_TITLE}
      subtitle={MANUAL_SUBTITLE}
      sections={MANUAL_SECTIONS}
      closeLabel="关闭手册"
      onClose={() => controller.closeCustomScreen()}
    />
  );
}

/** 注册可由对话/区域事件 openCustomScreen('manual') 打开的冒险手册 */
registerCustomScreen('manual', ManualCustomScreen);
