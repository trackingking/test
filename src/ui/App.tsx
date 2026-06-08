import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentRequestPayload,
  AgentResponsePayload,
  ElementInfo,
  ElementTreeNode,
  PluginResponse,
  TrackingPlan
} from '../shared/types';
import './styles.css';

type PendingRequest = {
  resolve: (value: PluginResponse) => void;
  reject: (reason?: unknown) => void;
};

const DEFAULT_AGENT_ENDPOINT = 'http://localhost:3000/api/generate-tracking';

function App() {
  const [selectedElement, setSelectedElement] = useState<ElementInfo | null>(null);
  const [requirement, setRequirement] = useState('');
  const [agentEndpoint, setAgentEndpoint] = useState(DEFAULT_AGENT_ENDPOINT);
  const [trackingPlans, setTrackingPlans] = useState<TrackingPlan[]>([]);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [status, setStatus] = useState('请在 Figma 画布中选择一个元素或 Frame。');
  const [isGenerating, setIsGenerating] = useState(false);
  const pendingRequests = useRef(new Map<string, PendingRequest>());

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const message = event.data.pluginMessage as PluginResponse | undefined;

      if (!message) {
        return;
      }

      if (message.type === 'selection-changed') {
        setSelectedElement(message.node);
        setStatus(message.node ? `已选中：${message.node.name}` : '请选择单个元素或 Frame。');
        return;
      }

      if ('requestId' in message && message.requestId) {
        const pending = pendingRequests.current.get(message.requestId);

        if (!pending) {
          return;
        }

        pendingRequests.current.delete(message.requestId);

        if (message.type === 'error') {
          pending.reject(new Error(message.message));
        } else {
          pending.resolve(message);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    postToPlugin({ type: 'get-current-selection' }, pendingRequests.current)
      .then((response) => {
        if (response.type === 'current-selection-response') {
          setSelectedElement(response.node);
        }
      })
      .catch((error) => {
        setStatus(error instanceof Error ? error.message : String(error));
      });

    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  const requestPlugin = useCallback((message: Record<string, unknown>) => {
    return postToPlugin(message, pendingRequests.current);
  }, []);

  const selectedSummary = useMemo(() => {
    if (!selectedElement) {
      return null;
    }

    const box = selectedElement.absoluteBoundingBox;

    return [
      `ID: ${selectedElement.id}`,
      `类型: ${selectedElement.type}`,
      box ? `位置: x=${Math.round(box.x)}, y=${Math.round(box.y)}` : '位置: 暂无',
      box ? `尺寸: ${Math.round(box.width)} x ${Math.round(box.height)}` : '尺寸: 暂无'
    ];
  }, [selectedElement]);

  const handleRefreshSelection = async () => {
    try {
      const response = await requestPlugin({
        type: 'get-current-selection'
      });

      if (response.type === 'current-selection-response') {
        setSelectedElement(response.node);
        setStatus(response.node ? `已刷新选择：${response.node.name}` : '请选择单个元素或 Frame。');
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }
  };

  const handleExportScreenshot = async () => {
    if (!selectedElement) {
      setStatus('请先选择一个元素或 Frame。');
      return;
    }

    try {
      const response = await requestPlugin({
        type: 'export-screenshot',
        nodeId: selectedElement.id
      });

      if (response.type === 'screenshot-response') {
        setScreenshot(response.data);
        setStatus('截图已导出到插件 UI。');
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }
  };

  const handleGeneratePlan = async () => {
    if (!selectedElement) {
      setStatus('请先选择一个元素或 Frame。');
      return;
    }

    setIsGenerating(true);
    setStatus('正在整理元素信息、截图和元素树...');

    try {
      const [nodeInfoResponse, treeResponse, screenshotResponse] = await Promise.all([
        requestPlugin({ type: 'get-node-info', nodeId: selectedElement.id }),
        requestPlugin({ type: 'get-node-tree', nodeId: selectedElement.id }),
        requestPlugin({ type: 'export-screenshot', nodeId: selectedElement.id })
      ]);

      if (
        nodeInfoResponse.type !== 'node-info-response' ||
        treeResponse.type !== 'node-tree-response' ||
        screenshotResponse.type !== 'screenshot-response'
      ) {
        throw new Error('插件返回了非预期的数据。');
      }

      setScreenshot(screenshotResponse.data);

      const payload: AgentRequestPayload = {
        requirement,
        element: nodeInfoResponse.data,
        elementTree: treeResponse.data,
        screenshotBase64: screenshotResponse.data
      };

      const plan = await generateTrackingPlan(payload, agentEndpoint.trim());
      setTrackingPlans((current) => [plan, ...current.filter((item) => item.id !== plan.id)]);
      setStatus('埋点方案已生成，可点击“创建红框标注”写回 Figma 画布。');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCreateAnnotation = async (plan: TrackingPlan) => {
    try {
      const response = await requestPlugin({
        type: 'create-annotation',
        nodeId: plan.elementId,
        plan
      });

      if (response.type === 'annotation-created') {
        setStatus(`已创建 ${response.annotationIds.length} 个画布标注节点。`);
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <main className="app-shell">
      <section className="header">
        <div>
          <p className="eyebrow">Figma Tracking Agent MVP</p>
          <h1>埋点设计助手</h1>
        </div>
        <button className="secondary-button" onClick={handleRefreshSelection}>
          刷新选择
        </button>
      </section>

      <section className="panel">
        <h2>当前选中元素</h2>
        {selectedElement ? (
          <div className="selected-card">
            <strong>{selectedElement.name}</strong>
            {selectedSummary?.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        ) : (
          <p className="muted">请在 Figma 画布中选择单个元素或 Frame。</p>
        )}
      </section>

      <section className="panel">
        <label htmlFor="requirement">需求描述 / PRD 摘要</label>
        <textarea
          id="requirement"
          value={requirement}
          onChange={(event) => setRequirement(event.target.value)}
          placeholder="例如：需要分析商品详情页从曝光到点击立即购买的转化路径。"
        />

        <label htmlFor="agent-endpoint">后端 Agent API</label>
        <input
          id="agent-endpoint"
          value={agentEndpoint}
          onChange={(event) => setAgentEndpoint(event.target.value)}
          placeholder={DEFAULT_AGENT_ENDPOINT}
        />
        <p className="hint">
          如果暂时没有后端，保留为空会使用本地启发式方案；接入后端时需同步更新 manifest 的网络白名单。
        </p>

        <div className="button-row">
          <button onClick={handleGeneratePlan} disabled={!selectedElement || isGenerating}>
            {isGenerating ? '生成中...' : '生成埋点方案'}
          </button>
          <button className="secondary-button" onClick={handleExportScreenshot} disabled={!selectedElement}>
            导出截图
          </button>
        </div>
      </section>

      {screenshot ? (
        <section className="panel">
          <h2>截图预览</h2>
          <img className="screenshot" src={screenshot} alt="Figma selected node screenshot" />
        </section>
      ) : null}

      <section className="panel">
        <div className="section-title">
          <h2>埋点方案</h2>
          <span>{trackingPlans.length}</span>
        </div>

        {trackingPlans.length === 0 ? (
          <p className="muted">还没有生成埋点方案。</p>
        ) : (
          <div className="tracking-list">
            {trackingPlans.map((plan) => (
              <article className="tracking-card" key={plan.id}>
                <div className="tracking-card-header">
                  <strong>{plan.eventName}</strong>
                  <span>{plan.eventType}</span>
                </div>
                <p>{plan.trigger}</p>
                <p className="muted">{plan.reason}</p>
                <ul>
                  {plan.properties.map((property) => (
                    <li key={property.key}>
                      <code>{property.key}</code>
                      <span>{property.description}</span>
                    </li>
                  ))}
                </ul>
                <button className="outline-button" onClick={() => handleCreateAnnotation(plan)}>
                  创建红框标注
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <p className="status">{status}</p>
    </main>
  );
}

function postToPlugin(message: Record<string, unknown>, pendingRequests: Map<string, PendingRequest>) {
  const requestId = crypto.randomUUID();
  const payload = { ...message, requestId };

  const request = new Promise<PluginResponse>((resolve, reject) => {
    pendingRequests.set(requestId, { resolve, reject });
  });

  parent.postMessage({ pluginMessage: payload }, '*');

  return request;
}

async function generateTrackingPlan(payload: AgentRequestPayload, endpoint: string): Promise<TrackingPlan> {
  if (!endpoint) {
    return createFallbackPlan(payload.element, payload.requirement);
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`后端 Agent 请求失败：${response.status}`);
    }

    const result = (await response.json()) as AgentResponsePayload | TrackingPlan;
    const plan = 'plan' in result ? result.plan : result;

    return normalizePlan(plan, payload.element, payload.requirement);
  } catch (error) {
    console.warn('Agent request failed, using fallback plan.', error);
    return createFallbackPlan(payload.element, payload.requirement);
  }
}

function normalizePlan(plan: TrackingPlan, element: ElementInfo, requirement: string): TrackingPlan {
  return {
    id: plan.id || `tracking-${element.id.replace(/[^a-zA-Z0-9]/g, '-')}`,
    elementId: plan.elementId || element.id,
    elementName: plan.elementName || element.name,
    eventName: plan.eventName || createEventName(element),
    eventType: plan.eventType || 'click',
    trigger: plan.trigger || `用户点击 ${element.name} 时触发。`,
    description: plan.description || requirement || `采集 ${element.name} 的用户行为。`,
    reason: plan.reason || '该元素可能承载关键业务动作，需要纳入埋点采集方案。',
    properties: plan.properties?.length ? plan.properties : createDefaultProperties()
  };
}

function createFallbackPlan(element: ElementInfo, requirement: string): TrackingPlan {
  return {
    id: `tracking-${element.id.replace(/[^a-zA-Z0-9]/g, '-')}`,
    elementId: element.id,
    elementName: element.name,
    eventName: createEventName(element),
    eventType: inferEventType(element),
    trigger: `用户与“${element.name}”发生交互时触发。`,
    description: requirement || `基于 Figma 元素“${element.name}”生成的埋点采集建议。`,
    reason: '当前未接入后端 Agent，先使用本地规则生成可编辑的 MVP 方案。',
    properties: createDefaultProperties()
  };
}

function inferEventType(element: ElementInfo): TrackingPlan['eventType'] {
  const text = `${element.name} ${element.type}`.toLowerCase();

  if (text.includes('banner') || text.includes('card') || text.includes('曝光')) {
    return 'exposure';
  }

  if (text.includes('input') || text.includes('search') || text.includes('表单')) {
    return 'submit';
  }

  return 'click';
}

function createEventName(element: ElementInfo): string {
  const normalizedName = element.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const fallback = element.id.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();

  return `figma_${normalizedName || fallback}_${inferEventType(element)}`;
}

function createDefaultProperties() {
  return [
    {
      key: 'page_name',
      type: 'string' as const,
      required: true,
      description: '当前页面名称',
      source: '页面上下文'
    },
    {
      key: 'element_id',
      type: 'string' as const,
      required: true,
      description: 'Figma 元素 ID 或前端元素标识',
      source: 'Figma 节点信息'
    },
    {
      key: 'element_name',
      type: 'string' as const,
      required: true,
      description: 'Figma 元素名称',
      source: 'Figma 节点信息'
    }
  ];
}

export default App;
