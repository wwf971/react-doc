import { RegisteredComp } from '@wwf971/react-doc';
import cardsText from './cards.yaml?raw';
import sceneOverviewText from './scene-overview.yaml?raw';
import sceneMappingText from './scene-mapping.yaml?raw';
import sceneBatchText from './scene-batch.yaml?raw';

// A scene of the migration drawn by DiagramERAnimation of the package cloud-dev-vis.
// The text of a scene follows the shared cards, one yaml document:
// the cards are its nodeDefineById.
const sceneTextById = { overview: sceneOverviewText, mapping: sceneMappingText, batch: sceneBatchText };

export function MigrationAnimation({ data = {}, config = {}, onEvent }) {
  const sceneText = sceneTextById[data.scene];
  if (!sceneText) return <p role="alert">MigrationAnimation: unknown scene "{data.scene}" (known: {Object.keys(sceneTextById).join(', ')}).</p>;
  return (
    <RegisteredComp
      compName="DiagramERAnimation"
      placement={config.placement ?? 'mdx'}
      input={{ data: { source: `${cardsText}\n${sceneText}`, title: data.title, height: data.height } }}
      configRuntime={config}
      onEventRuntime={onEvent}
    />
  );
}

export const migrationAnimationDefineOptions = {
  placementList: ['mdx', 'commentBlock'],
  expose: { meta: { label: 'Migration animation', description: 'A scene of the database migration, moving between named states.' } },
};
