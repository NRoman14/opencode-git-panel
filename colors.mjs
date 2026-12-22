// VS Code-inspired colors. Text and surfaces still come from the OpenCode theme.
export function explorerColors(mode = 'dark') {
  return mode === 'light' ? {
    folder:'#795E26', typeScript:'#005A9E', javaScript:'#795E26', data:'#895503',
    markdown:'#005A9E', python:'#107C10', style:'#6F42A8', image:'#6F42A8',
    accent:'#005FB8', selected:'#CDE8FF', inactive:'#E4E6E8', selectedText:'#111111',
    git:{M:'#895503',A:'#107C10','?':'#107C10',D:'#A1260D',R:'#0070C1',C:'#0070C1',U:'#B5200D','•':'#895503'},
  } : {
    folder:'#DCAA5F', typeScript:'#519ABA', javaScript:'#CBCB41', data:'#D7BA7D',
    markdown:'#75BEFF', python:'#73C991', style:'#C586C0', image:'#C586C0',
    accent:'#75BEFF', selected:'#094771', inactive:'#37373D', selectedText:'#FFFFFF',
    git:{M:'#E2C08D',A:'#73C991','?':'#73C991',D:'#F14C4C',R:'#4FC1FF',C:'#4FC1FF',U:'#F48771','•':'#E2C08D'},
  };
}
export function fileIcon(name, colors) {
  const extension=name.toLowerCase().split('.').at(-1);
  if(['ts','tsx','mts','cts'].includes(extension))return {text:'TS',color:colors.typeScript};
  if(['js','jsx','mjs','cjs'].includes(extension))return {text:'JS',color:colors.javaScript};
  if(['json','jsonc','yaml','yml','toml','xml'].includes(extension))return {text:'{}',color:colors.data};
  if(['md','mdx','txt','rst'].includes(extension))return {text:'# ',color:colors.markdown};
  if(['py','pyi'].includes(extension))return {text:'Py',color:colors.python};
  if(['css','scss','sass','less'].includes(extension))return {text:'# ',color:colors.style};
  if(['png','jpg','jpeg','gif','webp','svg','ico'].includes(extension))return {text:'▧ ',color:colors.image};
  return {text:'· ',color:undefined};
}
