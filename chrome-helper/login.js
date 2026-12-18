// Report only navigation. Do not inspect credentials or page contents.
chrome.runtime.sendMessage({action:'loginRequired',version:1})
