const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const ts=require('typescript');
const jsx=(type,props)=>({type,props});
function harness({owner='owner',responseOwner=owner,failed=false,loading=false,reject=false,reportedCount=1,pro=false,planReady=true,lockedExtras=false}={}){
  const calls={marks:[],refresh:0,errors:[],deletes:[],navigation:[]};
  const hookState=[];let hookIndex=0;
  const service={cycle:'server-oil-cycle',baseline_mi:6000,since_mi:3000,interval_mi:3000,due:true};
  const bike={id:'bike',nickname:'Fixture',make:'Fixture',model:'Fixture'};
  const mileage={id:'bike',tracked_mi:9000,oil:service,tire:{...service,cycle:'server-tire-cycle',interval_mi:6000}};
  const state={uid:owner,myBikes:[bike],isLoading:false,isError:false,refetch(){calls.refresh++;}};
  Object.defineProperty(state,'myRides',{get(){throw Error('Garage must not calculate from the feed');}});
  const ui=new Proxy({}, {get:(_,name)=>name});
  const ports={
    react:{useState:initial=>{const index=hookIndex++;if(!(index in hookState))hookState[index]=initial;return [hookState[index],v=>{hookState[index]=typeof v==='function'?v(hookState[index]):v;if(typeof v==='string')calls.errors.push(v);}];}},
    'expo-router':{router:{navigate:p=>calls.navigation.push(p)}},
    'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{Text:'Text',View:'View',ScrollView:'ScrollView',Pressable:'Pressable',RefreshControl:'RefreshControl'},
    '@expo/vector-icons':{Feather:'Feather'},'@/components/media':{MediaImage:'MediaImage'},
    '@/components/chrome':{TopActions:'TopActions'},'@/components/forms':{BikeForm:'BikeForm'},
    '@/components/ui':{...ui,ScreenTop:'ScreenTop',ErrorState:'ErrorState',SignInCTA:'SignInCTA',content:{}},
    '@/components/GarageReminderSettings':{GarageReminderSettings:'GarageReminderSettings'},
    '@/lib/data':{useRedline:()=>state,useWrite:()=>({update:async()=>{},remove:async(...args)=>{calls.deletes.push(args);}})},
    '@/lib/usage':{useUsage:()=>({usage:planReady?{}:null,isPro:pro,usageLoading:!planReady,refetchUsage:async()=>{}})},
    '@/lib/geo':{fmtNum:v=>String(v)},
    '@workspace/api-client-react':{
      getGetGarageQueryKey:()=>['/api/redline/garage'],
      useGetGarage:options=>{calls.query=options;return {data:loading?undefined:{owner_id:responseOwner,bikes:Array.from({length:reportedCount},(_,i)=>{
        const id=i?'bike-'+i:'bike',locked=lockedExtras&&i>0;
        return {id,nickname:'Fixture '+i,locked,motorcycle:{...bike,id,nickname:'Fixture '+i,is_primary:i===0,created_date:'2026-01-0'+(i+1),notes:'Protected notes '+i},
          ...(locked?{}:{...mileage,id})};
      })},
        isError:failed,isLoading:loading,isFetching:loading,error:failed?Error('fixture'):null,async refetch(){calls.refresh++;}};},
      markGarageService:async(...args)=>{calls.marks.push(args);if(reject)throw Error('ambiguous response');return mileage;},
    },
    '@workspace/mototrack-ui/components/native/theme':{C:{},M:{},radii:{},s:{},space:{},T:{h3:{}}},
    '@workspace/mototrack-ui/components/native/haptics':{tap(){},warn(){},success(){}},
  };
  for(const name of ['button','card','chip','empty-state','layout','loading','typography','alert'])
    ports['@workspace/mototrack-ui/components/native/'+name]=ui;
  const exports={};
  const accessExports={};
  const access=ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../lib/garage-access.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInNewContext(access,{exports:accessExports});
  ports['@/lib/garage-access']=accessExports;
  const file=path.resolve(__dirname,'../app/(tabs)/garage.tsx');
  const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  vm.runInNewContext(source,{exports,require(name){if(name in ports)return ports[name];throw Error(name);}});
  function expand(node){
    if(node==null||typeof node!=='object')return node;
    if(Array.isArray(node))return node.map(expand);
    if(typeof node.type==='function')return expand(node.type(node.props));
    return {...node,props:{...node.props,children:expand(node.props?.children)}};
  }
  function nodes(node,predicate){
    if(!node||typeof node!=='object')return [];
    if(Array.isArray(node))return node.flatMap(n=>nodes(n,predicate));
    return [...(predicate(node)?[node]:[]),...nodes(node.props?.children,predicate)];
  }
  let tree;
  const render=()=>{hookIndex=0;tree=expand(exports.default());};
  render();
  return {calls,render,nodes:(p)=>nodes(tree,p)};
}
test('expired extras have locked covers, no edit or service actions, and confirmable deletion',async()=>{
  for(const lockedExtras of [false,true]){
    const h=harness({reportedCount:3,lockedExtras});
    assert.equal(h.nodes(n=>String(n.props?.testID).startsWith('locked-bike-')).length,2);
    assert.equal(h.nodes(n=>n.props?.accessibilityLabel==='Edit').length,1);
    assert.equal(h.nodes(n=>n.props?.accessibilityLabel==='Set as primary').length,1);
    assert.equal(h.nodes(n=>String(n.props?.testID).startsWith('mark-')).length,2);
    assert.ok(!JSON.stringify(h.nodes(n=>n.type==='Panel')).includes('Protected notes 1'));
    await h.nodes(n=>n.props?.testID==='bike-pro-bike-1')[0].props.onPress();
    assert.deepEqual(h.calls.navigation,['/upgrade']);
    await h.nodes(n=>n.props?.testID==='delete-locked-bike-1')[0].props.onPress();
    assert.equal(h.calls.deletes.length,0);h.render();
    await h.nodes(n=>n.props?.testID==='confirm-delete-bike-1')[0].props.onPress();
    assert.deepEqual(h.calls.deletes,[['Motorcycle','bike-1']]);
  }
});
test('active Pro displays every saved bike without a locked cover',()=>{
  const h=harness({reportedCount:3,pro:true});
  assert.equal(h.nodes(n=>String(n.props?.testID).startsWith('locked-bike-')).length,0);
  assert.equal(h.nodes(n=>n.props?.accessibilityLabel==='Edit').length,3);
});
test('Garage allows free users to add locked extras and waits only for the account check',()=>{
  for(const [args,disabled] of [[{reportedCount:1},false],[{reportedCount:2},false],[{reportedCount:3},false],[{reportedCount:1,pro:true},false],[{reportedCount:2,pro:true},false],[{planReady:false},true],[{reportedCount:0},false]]){
    const h=harness(args);
    const header=h.nodes(n=>n.type==='PageHeader')[0];
    assert.equal(header.props.actions.props.disabled,disabled);
    assert.equal(header.props.actions.props.label,'Add motorcycle');
    const form=h.nodes(n=>n.type==='BikeForm')[0];
    assert.equal(form.props.willLock,!args.pro && (args.reportedCount??1)>=1);
    assert.equal(header.props.eyebrow,'My Garage');assert.equal(header.props.title,'Your Stable');
  }
});
test('Garage consumes owner-keyed authoritative mileage and sends the correct service cycle',async()=>{
  const h=harness();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.query.query.queryKey)),['/api/redline/garage','owner']);
  for(const service of ['oil','tire']){
    const button=h.nodes(n=>n.props?.testID==='mark-bike'+service)[0];assert.ok(button);
    await button.props.onPress();
    const [id,input,options]=h.calls.marks.at(-1);
    assert.equal(id,'bike');assert.equal(input.service,service);assert.equal(input.expected_cycle,'server-'+service+'-cycle');
    assert.equal(options.headers['X-Reminder-Account'],'owner');
  }
  assert.equal(h.calls.refresh,4);
});
test('Garage hides service actions for failed, loading, signed-out and mismatched-owner snapshots',()=>{
  for(const options of [{failed:true},{loading:true},{owner:null},{responseOwner:'other'}]){
    const h=harness(options);
    assert.equal(h.nodes(n=>String(n.props?.testID).startsWith('mark-')).length,0);
    if(options.owner===null)assert.equal(h.nodes(n=>n.type==='GarageReminderSettings').length,0);
    if(options.failed||options.responseOwner)assert.ok(h.nodes(n=>n.type==='ErrorState').length);
  }
});
test('ambiguous service mark failure refreshes authoritative mileage and reports failure',async()=>{
  const h=harness({reject:true});await h.nodes(n=>n.props?.testID==='mark-bikeoil')[0].props.onPress();
  assert.equal(h.calls.refresh,2);assert.ok(h.calls.errors.some(s=>s.includes('Could not confirm')));
});
