type BoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type ElementInfo = {
  id: string;
  name: string;
  type: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  absoluteBoundingBox?: BoundingBox;
};

type ElementTreeNode = ElementInfo & {
  children?: ElementTreeNode[];
};

type TrackingProperty = {
  key: string;
  name?: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  required: boolean;
  description: string;
  source: string;
};

type TrackingPlan = {
  id: string;
  elementId: string;
  elementName: string;
  eventName: string;
  eventType: 'click' | 'exposure' | 'page_view' | 'submit' | 'change';
  trigger: string;
  description: string;
  reason: string;
  properties: TrackingProperty[];
};

type PluginRequest =
  | { type: 'get-current-selection'; requestId: string }
  | { type: 'get-node-info'; requestId: string; nodeId: string }
  | { type: 'get-node-tree'; requestId: string; nodeId: string }
  | { type: 'export-screenshot'; requestId: string; nodeId: string }
  | { type: 'create-annotation'; requestId: string; nodeId: string; plan: TrackingPlan };

const RED: RGB = { r: 1, g: 0, b: 0 };
const WHITE: RGB = { r: 1, g: 1, b: 1 };
const DARK_TEXT: RGB = { r: 0.12, g: 0.12, b: 0.12 };
const FONT: FontName = { family: 'Inter', style: 'Regular' };

figma.showUI(__html__, {
  width: 420,
  height: 680,
  themeColors: true
});

figma.ui.onmessage = (message: PluginRequest) => {
  void handlePluginMessage(message);
};

figma.on('selectionchange', () => {
  postSelection();
});

postSelection();

async function handlePluginMessage(message: PluginRequest): Promise<void> {
  try {
    switch (message.type) {
      case 'get-current-selection': {
        figma.ui.postMessage({
          type: 'current-selection-response',
          requestId: message.requestId,
          node: getSingleSelectionInfo()
        });
        break;
      }

      case 'get-node-info': {
        const node = getSceneNode(message.nodeId);
        figma.ui.postMessage({
          type: 'node-info-response',
          requestId: message.requestId,
          data: toElementInfo(node)
        });
        break;
      }

      case 'get-node-tree': {
        const node = getSceneNode(message.nodeId);
        figma.ui.postMessage({
          type: 'node-tree-response',
          requestId: message.requestId,
          data: toElementTree(node)
        });
        break;
      }

      case 'export-screenshot': {
        const node = getSceneNode(message.nodeId);
        const bytes = await node.exportAsync({
          format: 'PNG',
          constraint: { type: 'SCALE', value: 1 }
        });

        figma.ui.postMessage({
          type: 'screenshot-response',
          requestId: message.requestId,
          data: `data:image/png;base64,${figma.base64Encode(bytes)}`
        });
        break;
      }

      case 'create-annotation': {
        const node = getSceneNode(message.nodeId);
        const annotationIds = await createTrackingAnnotation(node, message.plan);

        figma.ui.postMessage({
          type: 'annotation-created',
          requestId: message.requestId,
          annotationIds
        });
        break;
      }
    }
  } catch (error) {
    figma.ui.postMessage({
      type: 'error',
      requestId: message.requestId,
      message: error instanceof Error ? error.message : String(error)
    });
  }
}

function postSelection(): void {
  figma.ui.postMessage({
    type: 'selection-changed',
    node: getSingleSelectionInfo()
  });
}

function getSingleSelectionInfo(): ElementInfo | null {
  const [selection] = figma.currentPage.selection;

  if (!selection || figma.currentPage.selection.length !== 1) {
    return null;
  }

  return toElementInfo(selection);
}

function getSceneNode(nodeId: string): SceneNode {
  const node = figma.getNodeById(nodeId);

  if (!node || !isSceneNode(node)) {
    throw new Error(`Node ${nodeId} was not found or is not a scene node.`);
  }

  return node;
}

function isSceneNode(node: BaseNode): node is SceneNode {
  return 'visible' in node;
}

function toElementInfo(node: SceneNode): ElementInfo {
  const box = getAbsoluteBoundingBox(node);
  const info: ElementInfo = {
    id: node.id,
    name: node.name,
    type: node.type
  };

  if ('x' in node) {
    info.x = node.x;
  }

  if ('y' in node) {
    info.y = node.y;
  }

  if ('width' in node) {
    info.width = node.width;
  }

  if ('height' in node) {
    info.height = node.height;
  }

  if (box) {
    info.absoluteBoundingBox = box;
  }

  return info;
}

function toElementTree(node: SceneNode, depth = 0, counter = { value: 0 }): ElementTreeNode {
  counter.value += 1;

  const tree: ElementTreeNode = toElementInfo(node);

  if (depth >= 5 || counter.value >= 250 || !('children' in node)) {
    return tree;
  }

  tree.children = node.children
    .filter((child): child is SceneNode => isSceneNode(child) && child.visible)
    .map((child) => toElementTree(child, depth + 1, counter));

  return tree;
}

function getAbsoluteBoundingBox(node: SceneNode): BoundingBox | undefined {
  if ('absoluteBoundingBox' in node && node.absoluteBoundingBox) {
    return {
      x: node.absoluteBoundingBox.x,
      y: node.absoluteBoundingBox.y,
      width: node.absoluteBoundingBox.width,
      height: node.absoluteBoundingBox.height
    };
  }

  if ('x' in node && 'y' in node && 'width' in node && 'height' in node) {
    return {
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height
    };
  }

  return undefined;
}

async function createTrackingAnnotation(node: SceneNode, plan: TrackingPlan): Promise<string[]> {
  const box = getAbsoluteBoundingBox(node);

  if (!box) {
    throw new Error('The selected node does not expose a bounding box.');
  }

  await figma.loadFontAsync(FONT);

  const annotationName = `Tracking - ${plan.eventName}`;
  const padding = 12;
  const cardWidth = 300;
  const cardX = box.x + box.width + 40;
  const cardY = box.y;

  const frame = figma.createRectangle();
  frame.name = `${annotationName} - red box`;
  frame.x = box.x;
  frame.y = box.y;
  frame.resize(box.width, box.height);
  frame.fills = [];
  frame.strokes = [{ type: 'SOLID', color: RED }];
  frame.strokeWeight = 2;

  const text = figma.createText();
  text.name = `${annotationName} - note`;
  text.fontName = FONT;
  text.fontSize = 12;
  text.fills = [{ type: 'SOLID', color: DARK_TEXT }];
  text.characters = formatPlan(plan);
  text.x = cardX + padding;
  text.y = cardY + padding;
  text.resize(cardWidth - padding * 2, text.height);

  const cardHeight = Math.max(120, text.height + padding * 2);
  const card = figma.createRectangle();
  card.name = `${annotationName} - card`;
  card.x = cardX;
  card.y = cardY;
  card.resize(cardWidth, cardHeight);
  card.fills = [{ type: 'SOLID', color: WHITE }];
  card.strokes = [{ type: 'SOLID', color: RED }];
  card.strokeWeight = 1;
  card.cornerRadius = 8;

  const line = figma.createLine();
  line.name = `${annotationName} - connector`;
  line.strokes = [{ type: 'SOLID', color: RED }];
  line.strokeWeight = 1;

  const start = {
    x: box.x + box.width,
    y: box.y + box.height / 2
  };
  const end = {
    x: cardX,
    y: cardY + cardHeight / 2
  };
  const dx = end.x - start.x;
  const dy = end.y - start.y;

  line.x = start.x;
  line.y = start.y;
  line.resize(Math.sqrt(dx * dx + dy * dy), 0);
  line.rotation = (Math.atan2(dy, dx) * 180) / Math.PI;

  figma.currentPage.appendChild(text);
  figma.currentPage.selection = [frame, line, card, text];
  figma.viewport.scrollAndZoomIntoView([frame, card]);

  return [frame.id, line.id, card.id, text.id];
}

function formatPlan(plan: TrackingPlan): string {
  const properties = plan.properties.length
    ? plan.properties.map((property) => `- ${property.key}: ${property.description}`).join('\n')
    : '- 暂无业务参数';

  return [
    `埋点元素：${plan.elementName}`,
    `事件名称：${plan.eventName}`,
    `事件类型：${plan.eventType}`,
    `触发时机：${plan.trigger}`,
    `说明：${plan.description}`,
    `参数：`,
    properties
  ].join('\n');
}
