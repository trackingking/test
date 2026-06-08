export type RGBColor = {
  r: number;
  g: number;
  b: number;
};

export type BoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ElementInfo = {
  id: string;
  name: string;
  type: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  absoluteBoundingBox?: BoundingBox;
};

export type ElementTreeNode = ElementInfo & {
  children?: ElementTreeNode[];
};

export type TrackingProperty = {
  key: string;
  name?: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  required: boolean;
  description: string;
  source: string;
};

export type TrackingPlan = {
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

export type PluginRequest =
  | { type: 'get-current-selection'; requestId: string }
  | { type: 'get-node-info'; requestId: string; nodeId: string }
  | { type: 'get-node-tree'; requestId: string; nodeId: string }
  | { type: 'export-screenshot'; requestId: string; nodeId: string }
  | { type: 'create-annotation'; requestId: string; nodeId: string; plan: TrackingPlan };

export type PluginResponse =
  | { type: 'selection-changed'; node: ElementInfo | null }
  | { type: 'current-selection-response'; requestId: string; node: ElementInfo | null }
  | { type: 'node-info-response'; requestId: string; data: ElementInfo }
  | { type: 'node-tree-response'; requestId: string; data: ElementTreeNode }
  | { type: 'screenshot-response'; requestId: string; data: string }
  | { type: 'annotation-created'; requestId: string; annotationIds: string[] }
  | { type: 'error'; requestId?: string; message: string };

export type AgentRequestPayload = {
  requirement: string;
  element: ElementInfo;
  elementTree?: ElementTreeNode;
  screenshotBase64?: string;
};

export type AgentResponsePayload = {
  plan: TrackingPlan;
};
