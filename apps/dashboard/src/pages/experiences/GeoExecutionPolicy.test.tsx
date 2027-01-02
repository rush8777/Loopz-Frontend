import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {GeoExecutionPolicy} from "./GeoExecutionPolicy";
const api=vi.hoisted(()=>({executionPolicy:vi.fn(),updateExecutionPolicy:vi.fn()}));
vi.mock("@/api/interfaceKnowledge",()=>({interfaceKnowledgeApi:()=>api}));
it("displays server-owned effective permission modes and saves website settings without losing existing restrictions",async()=>{
  const state={available:true,revision:"revision",policy:{enabled:false,websites:[{siteId:"other",autoApprove:true,inputs:true,navigation:true}],controls:[],denied:[{siteId:"site",routePrefix:"/billing"}]},
    adaptiveEffective:{enabled:false,categories:[{risk:"critical",mode:"human",reason:"Human-controlled by server."}]}};
  api.executionPolicy.mockResolvedValue(state);
  api.updateExecutionPolicy.mockImplementation(async(_revision,policy)=>({...state,revision:"next",policy}));
  render(<GeoExecutionPolicy orgId="org" siteId="site" editable/>);
  await screen.findByText("Human-controlled by server.");
  fireEvent.click(screen.getByRole("switch",{name:"Enable workspace execution"}));
  fireEvent.click(screen.getByRole("switch",{name:"Enable adaptive execution for this website"}));
  fireEvent.change(screen.getByLabelText("Authorized route prefixes"),{target:{value:"/projects, /crm"}});
  fireEvent.click(screen.getByRole("button",{name:"Save execution policy"}));
  await waitFor(()=>expect(api.updateExecutionPolicy).toHaveBeenCalledWith("revision",expect.objectContaining({
    enabled:true,denied:state.policy.denied,websites:expect.arrayContaining([state.policy.websites[0],expect.objectContaining({siteId:"site",adaptive:expect.objectContaining({enabled:true,routes:["/projects","/crm"]})})])
  })));
});
