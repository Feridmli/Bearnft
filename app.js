// ================= Konfiqurasiya =================
const CONTRACT_ADDRESS = "SENIN_KONTRAKT_ADRESIN"; // buraya dəyiş
const NETWORK_NAME = "mainnet"; // mainnet / goerli / sepolia
const ABI = [
  "function mint(uint256 quantity) external payable",
  "function maxPerWallet() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function MAX_SUPPLY() view returns (uint256)",
  "function mintPrice() view returns (uint256)"
];

// ================= DOM =================
const connectBtn = document.getElementById("connectBtn");
const mintBtn = document.getElementById("mintBtn");
const statusEl = document.getElementById("status");
const totalSupplyEl = document.getElementById("totalSupply");

// ================= State =================
let web3Modal;
let externalProvider = null;
let provider = null;
let signer = null;
let userAddress = null;

// ================= Helper =================
function shortAddress(addr){
  if(!addr) return "";
  return `${addr.substring(0,6)}...${addr.slice(-4)}`;
}

async function resetState(){
  if(externalProvider && externalProvider.disconnect) await externalProvider.disconnect().catch(()=>{});
  externalProvider = null; provider = null; signer = null; userAddress = null;
  if(web3Modal) web3Modal.clearCachedProvider();
  statusEl.textContent = "Wallet not connected";
  totalSupplyEl.textContent = "0 / 0 minted";
}

// ================= Web3Modal =================
function initWeb3Modal(){
  const WalletConnectProvider = window.WalletConnectProvider.default;
  const CoinbaseWalletSDK = window.CoinbaseWalletSDK;

  const providerOptions = {
    walletconnect: {
      package: WalletConnectProvider,
      options: {
        rpc: {
          1: "https://rpc.ankr.com/eth",
          5: "https://rpc.ankr.com/eth_goerli",
          11155111: "https://rpc.ankr.com/eth_sepolia"
        },
        qrcode: true
      }
    },
    coinbasewallet: {
      package: CoinbaseWalletSDK,
      options: {
        appName: "BearHustle Mint",
        rpc: "https://rpc.ankr.com/eth",
        chainId: 1
      }
    }
  };

  web3Modal = new window.Web3Modal.default({
    network: NETWORK_NAME,
    cacheProvider: true,
    providerOptions
  });
}

async function subscribeProviderEvents(rawProvider){
  if(!rawProvider.on) return;
  rawProvider.on("accountsChanged", async (accounts) => {
    if(accounts.length === 0) resetState();
    else { userAddress = accounts[0]; statusEl.textContent = `Connected: ${shortAddress(userAddress)}`; await refreshSupply(); }
  });
  rawProvider.on("chainChanged", async (chainId) => { await refreshSupply(); });
  rawProvider.on("disconnect", resetState);
}

// ================= Connect / Disconnect =================
async function connectWallet(){
  try{
    externalProvider = await web3Modal.connect();
    provider = new ethers.providers.Web3Provider(externalProvider);
    signer = provider.getSigner();
    userAddress = await signer.getAddress();
    statusEl.textContent = `Connected: ${shortAddress(userAddress)}`;
    connectBtn.textContent = "Disconnect";
    await subscribeProviderEvents(externalProvider);
    await refreshSupply();
  } catch(err){
    console.error(err);
    statusEl.textContent = "Connection failed";
  }
}

// ================= Refresh Total Supply =================
async function refreshSupply(){
  if(!provider) return;
  try {
    const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, provider);
    const [ts, ms] = await Promise.all([contract.totalSupply(), contract.MAX_SUPPLY()]);
    totalSupplyEl.textContent = `${ts.toString()} / ${ms.toString()} minted`;
  } catch(err){
    console.error(err);
    totalSupplyEl.textContent = "Error fetching supply";
  }
}

// ================= Mint Max Available =================
async function mintMaxAvailable(){
  if(!signer){ alert("Connect your wallet first!"); return; }
  const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
  try{
    mintBtn.disabled = true;
    statusEl.textContent = "Checking allowances...";
    const [maxPerWalletBN, userBalBN, totalSupplyBN, maxSupplyBN, mintPriceBN] = await Promise.all([
      contract.maxPerWallet(),
      contract.balanceOf(userAddress),
      contract.totalSupply(),
      contract.MAX_SUPPLY(),
      contract.mintPrice()
    ]);

    const availableToMint = Math.min(maxPerWalletBN.toNumber() - userBalBN.toNumber(),
                                     maxSupplyBN.toNumber() - totalSupplyBN.toNumber());
    if(availableToMint <= 0){ statusEl.textContent = "You cannot mint more NFTs"; mintBtn.disabled = false; return; }

    statusEl.textContent = `Minting ${availableToMint} NFT(s)...`;
    const tx = await contract.mint(availableToMint, { value: mintPriceBN.mul(availableToMint) });
    statusEl.textContent = `Transaction sent: ${tx.hash}`;
    await tx.wait();
    statusEl.textContent = `Successfully minted ${availableToMint} NFT(s)!`;
    await refreshSupply();
    mintBtn.disabled = false;
  } catch(err){
    console.error(err);
    statusEl.textContent = `Mint failed: ${err.message.substring(0,200)}`;
    mintBtn.disabled = false;
  }
}

// ================= Events =================
connectBtn.addEventListener("click", async ()=>{
  if(!web3Modal) initWeb3Modal();
  if(!provider) await connectWallet();
  else await resetState();
});

mintBtn.addEventListener("click", async ()=>{ await mintMaxAvailable(); });

// ================= Auto connect if cached =================
window.addEventListener("load", async ()=>{
  initWeb3Modal();
  if(web3Modal && web3Modal.cachedProvider) await connectWallet().catch(()=>{});
});