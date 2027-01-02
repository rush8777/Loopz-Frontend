import {useEffect,useMemo,useState} from "react";
import {Button,Input,Label,Switch} from "@movcues/ui";
import {interfaceKnowledgeApi,type AdaptiveExecutionSettings,type ExecutionPolicyState} from "@/api/interfaceKnowledge";
const initial:AdaptiveExecutionSettings={enabled:false,routes:["/"],low:true,moderate:false,draftRoutes:[],maxActions:40,maxModelCalls:40,timeoutSeconds:600};
const split=(value:string)=>value.split(/[,\n]/).map(x=>x.trim()).filter(Boolean);
export function GeoExecutionPolicy({orgId,siteId,editable}:{orgId:string;siteId:string;editable:boolean}) {
  const api=useMemo(()=>interfaceKnowledgeApi(orgId,siteId),[orgId,siteId]);
  const [state,setState]=useState<ExecutionPolicyState|null>(null);
  const [settings,setSettings]=useState<AdaptiveExecutionSettings>(initial);
  const [routes,setRoutes]=useState("/");
  const [drafts,setDrafts]=useState("");
  const [enabled,setEnabled]=useState(false);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const apply=(value:ExecutionPolicyState)=>{
    const next=value.policy.websites?.find(item=>item.siteId===siteId)?.adaptive??initial;
    setState(value);setSettings(next);setRoutes(next.routes.join(", "));setDrafts(next.draftRoutes.join(", "));setEnabled(value.policy.enabled);
  };
  useEffect(()=>{
    if(!api.executionPolicy) return;
    const abort=new AbortController();
    setState(null);setError("");
    api.executionPolicy(abort.signal).then(value=>{if(!abort.signal.aborted)apply(value);}).catch(()=>{if(!abort.signal.aborted)setError("Execution policy could not be loaded.");});
    return ()=>abort.abort();
  },[api,siteId]);
  async function save(){
    if(!state||!editable||saving)return;
    setSaving(true);setError("");
    try {
      const site=state.policy.websites?.find(item=>item.siteId===siteId)??{siteId,autoApprove:false,navigation:false,inputs:false};
      const policy={...state.policy,enabled,websites:[...(state.policy.websites??[]).filter(item=>item.siteId!==siteId),
        {...site,adaptive:{...settings,routes:split(routes),draftRoutes:split(drafts)}}]};
      apply(await api.updateExecutionPolicy(state.revision,policy));
    }catch{setError("Could not save the policy. Check route prefixes and budgets, or reload if another administrator changed it.");}
    finally{setSaving(false);}
  }
  return <section className="grid gap-4 border-t pt-4" aria-label="Website execution policy">
    <div><h3 className="text-sm font-semibold">Website execution policy</h3><p className="mt-1 text-sm text-muted-foreground">Permit Geo to observe authorized pages and execute eligible actions without scanning each page first. Existing page and control restrictions still apply.</p></div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {state&&!state.available?<p className="text-sm text-muted-foreground">Execution is not enabled for this website by the server.</p>:state&&<>
      <Label className="flex items-center justify-between gap-3">Enable workspace execution<Switch checked={enabled} disabled={!editable} onCheckedChange={setEnabled}/></Label>
      <Label className="flex items-center justify-between gap-3">Enable adaptive execution for this website<Switch checked={settings.enabled} disabled={!editable} onCheckedChange={value=>setSettings({...settings,enabled:value})}/></Label>
      <Label className="grid gap-1">Authorized route prefixes<Input value={routes} onChange={e=>setRoutes(e.target.value)} placeholder="/projects, /crm"/></Label>
      <p className="text-xs text-muted-foreground">Use comma-separated static paths. / includes all otherwise eligible routes.</p>
      <div className="grid gap-3 rounded-lg border p-3">
        <Label className="flex justify-between gap-3">Low risk – verified navigation and search<Switch checked={settings.low} onCheckedChange={low=>setSettings({...settings,low})}/></Label>
        <Label className="flex justify-between gap-3">Moderate risk – reversible preparation<Switch checked={settings.moderate} onCheckedChange={moderate=>setSettings({...settings,moderate})}/></Label>
        <Label className="grid gap-1">Draft-only route prefixes<Input value={drafts} onChange={e=>setDrafts(e.target.value)} placeholder="/projects/new"/></Label>
        <p className="text-xs text-muted-foreground">By allowing a draft route, you confirm its permitted form fields and reversible controls do not auto-save, submit or trigger persistent changes. Geo still blocks unknown effects. Leave blank if uncertain.</p>
        {state.adaptiveEffective&&<div className="grid gap-2 border-t pt-3">
          <h4 className="text-sm font-medium">Saved effective permissions</h4>
          {state.adaptiveEffective.categories.map(category=><div key={category.risk} className="grid gap-0.5"><div className="flex justify-between text-sm"><span className="capitalize">{category.risk}</span><span className="capitalize text-muted-foreground">{category.mode}</span></div><p className="text-xs text-muted-foreground">{category.reason}</p></div>)}
        </div>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Label className="grid gap-1">Action budget<Input type="number" min={1} max={100} value={settings.maxActions} onChange={e=>setSettings({...settings,maxActions:Number(e.target.value)})}/></Label>
        <Label className="grid gap-1">Model call budget<Input type="number" min={1} max={100} value={settings.maxModelCalls} onChange={e=>setSettings({...settings,maxModelCalls:Number(e.target.value)})}/></Label>
        <Label className="grid gap-1">Timeout (seconds)<Input type="number" min={30} max={900} value={settings.timeoutSeconds} onChange={e=>setSettings({...settings,timeoutSeconds:Number(e.target.value)})}/></Label>
      </div>
      <Button type="button" className="w-fit" onClick={()=>void save()} disabled={!editable||saving}>{saving?"Saving…":"Save execution policy"}</Button>
    </>}
  </section>;
}
