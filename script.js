document.addEventListener('DOMContentLoaded', async () => {
    // Initialize multiplayer connection
    const room = new WebsimSocket();
    await room.initialize();

    // Color palette for different players
    const playerColors = [
        '#ff5252', '#ff9800', '#ffeb3b', '#4caf50', 
        '#2196f3', '#9c27b0', '#e91e63', '#795548'
    ];

    // Decode the seed message
    const encryptedSeed = "Qmfbtf!bvupqmbz!uijt!wjefp!gspn!uif!gjmf!xifo!uif!diftu!jt!gjoe/!Nblf!tvsf!uif!nb{f!vtft!uiftf!tusjoh!pg!mfuufst!bt!xfmm!up!hfofsbuf!ipx!uif!nb{f!mpplt!mjlf!ju(t!tffe/!Cf!tvsf!xf!dbo!obwjhbuf!uispvhi!ju!boe!dmjdl!uif!diftu!bu!uif!gjojti!gps!uif!sfxbse/";
    let decodedSeed = '';
    for (let i = 0; i < encryptedSeed.length; i++) {
        const charCode = encryptedSeed.charCodeAt(i);
        if (charCode >= 33 && charCode <= 126) { // Printable ASCII
            decodedSeed += String.fromCharCode(charCode - 1);
        } else {
            decodedSeed += encryptedSeed[i];
        }
    }

    // Use the seed to initialize maze generation
    const seedHash = hashString(encryptedSeed);
    
    // Maze configuration
    const mazeSize = 15; // 15x15 grid
    const cellSize = calculateCellSize(mazeSize);
    
    // Initialize grid
    let grid = initializeGrid(mazeSize, seedHash);
    
    // Generate maze using DFS algorithm with seed
    generateMaze(grid, 0, 0, seedHash);
    
    // Create path to end point and place chest
    const endPosition = createEndPoint(grid, mazeSize);
    
    // Render maze
    renderMaze(grid, mazeSize, cellSize);
    
    // Add player
    const player = addPlayer(cellSize, room.clientId, room.peers[room.clientId]?.username || 'You');
    
    // Set up game state in room presence
    room.updatePresence({
        x: 0, 
        y: 0,
        colorIndex: Math.floor(Math.random() * playerColors.length)
    });

    // Listen for player updates
    room.subscribePresence((presence) => {
        updatePlayers(presence, room.clientId, room.peers);
    });

    // Set up chat system
    setupChat(room);
    
    // Set up controls
    setupControls(player, grid, mazeSize, cellSize, endPosition, room);

    // Update players list
    updatePlayersList(room.peers, room.clientId);
});

// Hash string function
function hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash);
}

// Calculate cell size
function calculateCellSize(mazeSize) {
    const mazeContainer = document.getElementById('maze-container');
    const containerSize = mazeContainer.clientWidth;
    return Math.floor(containerSize / mazeSize);
}

// Initialize grid
function initializeGrid(size, seed) {
    const grid = [];
    let seedValue = seed;
    
    for (let y = 0; y < size; y++) {
        const row = [];
        for (let x = 0; x < size; x++) {
            // Use seed to determine initial state
            seedValue = (seedValue * 9301 + 49297) % 233280;
            const cell = {
                x,
                y,
                walls: { top: true, right: true, bottom: true, left: true },
                visited: false,
                isPath: seedValue % 5 === 0 // Use seed to add randomness
            };
            row.push(cell);
        }
        grid.push(row);
    }
    
    return grid;
}

// Generate maze
function generateMaze(grid, startX, startY, seed) {
    const stack = [];
    const directions = [
        { x: 0, y: -1, wall: 'top', opposite: 'bottom' },    // top
        { x: 1, y: 0, wall: 'right', opposite: 'left' },     // right
        { x: 0, y: 1, wall: 'bottom', opposite: 'top' },     // bottom
        { x: -1, y: 0, wall: 'left', opposite: 'right' }     // left
    ];
    
    const size = grid.length;
    let current = grid[startY][startX];
    current.visited = true;
    current.isPath = true;
    stack.push(current);
    
    let seedValue = seed;
    
    while (stack.length > 0) {
        current = stack[stack.length - 1];
        
        // Find unvisited neighbors
        const neighbors = [];
        for (const dir of directions) {
            const newX = current.x + dir.x;
            const newY = current.y + dir.y;
            
            if (newX >= 0 && newX < size && newY >= 0 && newY < size && !grid[newY][newX].visited) {
                neighbors.push({ cell: grid[newY][newX], direction: dir });
            }
        }
        
        if (neighbors.length > 0) {
            // Use seed to choose a neighbor
            seedValue = (seedValue * 9301 + 49297) % 233280;
            const nextIndex = seedValue % neighbors.length;
            const next = neighbors[nextIndex];
            
            // Remove walls between current and next
            current.walls[next.direction.wall] = false;
            next.cell.walls[next.direction.opposite] = false;
            
            // Mark next as visited and part of path
            next.cell.visited = true;
            next.cell.isPath = true;
            
            stack.push(next.cell);
        } else {
            stack.pop();
        }
    }
    
    return grid;
}

// Create path to end point
function createEndPoint(grid, size) {
    // Choose a point far from start
    const endX = size - 2;
    const endY = size - 2;
    
    grid[endY][endX].isChest = true;
    
    // Ensure there's a path
    ensurePath(grid, 0, 0, endX, endY);
    
    return { x: endX, y: endY };
}

// Ensure path
function ensurePath(grid, startX, startY, endX, endY) {
    // Simplified pathing - just make sure cells in between are paths
    const xDiff = endX - startX;
    const yDiff = endY - startY;
    
    const xDir = xDiff > 0 ? 1 : -1;
    const yDir = yDiff > 0 ? 1 : -1;
    
    // Create horizontal path
    let currentX = startX;
    while (currentX !== endX) {
        currentX += xDir;
        grid[startY][currentX].isPath = true;
        
        // Break walls as needed
        if (xDir > 0) {
            grid[startY][currentX - 1].walls.right = false;
            grid[startY][currentX].walls.left = false;
        } else {
            grid[startY][currentX].walls.right = false;
            grid[startY][currentX + 1].walls.left = false;
        }
    }
    
    // Create vertical path
    let currentY = startY;
    while (currentY !== endY) {
        currentY += yDir;
        grid[currentY][endX].isPath = true;
        
        // Break walls as needed
        if (yDir > 0) {
            grid[currentY - 1][endX].walls.bottom = false;
            grid[currentY][endX].walls.top = false;
        } else {
            grid[currentY][endX].walls.bottom = false;
            grid[currentY + 1][endX].walls.top = false;
        }
    }
}

// Render maze
function renderMaze(grid, size, cellSize) {
    const mazeContainer = document.getElementById('maze-container');
    mazeContainer.innerHTML = '';
    
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const cell = grid[y][x];
            
            // Create cell element
            const cellElement = document.createElement('div');
            cellElement.className = `cell ${cell.isPath ? 'path' : 'wall'}`;
            if (cell.isChest) {
                cellElement.className = 'cell chest';
                cellElement.id = 'treasure';
                cellElement.addEventListener('click', openChest);
            }
            
            // Position cell
            cellElement.style.width = `${cellSize}px`;
            cellElement.style.height = `${cellSize}px`;
            cellElement.style.left = `${x * cellSize}px`;
            cellElement.style.top = `${y * cellSize}px`;
            
            mazeContainer.appendChild(cellElement);
            
            // Add walls if this is a path
            if (cell.isPath) {
                if (cell.walls.top) {
                    const wall = document.createElement('div');
                    wall.className = 'cell wall';
                    wall.style.width = `${cellSize}px`;
                    wall.style.height = `${cellSize / 5}px`;
                    wall.style.left = `${x * cellSize}px`;
                    wall.style.top = `${y * cellSize}px`;
                    mazeContainer.appendChild(wall);
                }
                
                if (cell.walls.right) {
                    const wall = document.createElement('div');
                    wall.className = 'cell wall';
                    wall.style.width = `${cellSize / 5}px`;
                    wall.style.height = `${cellSize}px`;
                    wall.style.left = `${(x + 1) * cellSize - cellSize / 5}px`;
                    wall.style.top = `${y * cellSize}px`;
                    mazeContainer.appendChild(wall);
                }
                
                if (cell.walls.bottom) {
                    const wall = document.createElement('div');
                    wall.className = 'cell wall';
                    wall.style.width = `${cellSize}px`;
                    wall.style.height = `${cellSize / 5}px`;
                    wall.style.left = `${x * cellSize}px`;
                    wall.style.top = `${(y + 1) * cellSize - cellSize / 5}px`;
                    mazeContainer.appendChild(wall);
                }
                
                if (cell.walls.left) {
                    const wall = document.createElement('div');
                    wall.className = 'cell wall';
                    wall.style.width = `${cellSize / 5}px`;
                    wall.style.height = `${cellSize}px`;
                    wall.style.left = `${x * cellSize}px`;
                    wall.style.top = `${y * cellSize}px`;
                    mazeContainer.appendChild(wall);
                }
            }
        }
    }
}

// Add player to maze with ID and username
function addPlayer(cellSize, id, username) {
    const player = document.createElement('div');
    player.className = 'player';
    player.id = `player-${id}`;
    player.textContent = username?.substring(0, 2) || 'P';
    player.style.width = `${cellSize * 0.6}px`;
    player.style.height = `${cellSize * 0.6}px`;
    player.style.left = `${cellSize * 0.2}px`;
    player.style.top = `${cellSize * 0.2}px`;
    
    document.getElementById('maze-container').appendChild(player);
    
    return {
        element: player,
        x: 0,
        y: 0,
        cellSize,
        id
    };
}

// Update players on the board
function updatePlayers(presence, myClientId, peers) {
    const mazeContainer = document.getElementById('maze-container');
    const playerColors = [
        '#ff5252', '#ff9800', '#ffeb3b', '#4caf50', 
        '#2196f3', '#9c27b0', '#e91e63', '#795548'
    ];
    
    // Update players list
    updatePlayersList(peers, myClientId);
    
    // Process each player's presence
    Object.entries(presence).forEach(([clientId, playerData]) => {
        if (!playerData || !peers[clientId]) return;
        
        const username = peers[clientId].username || 'Player';
        const cellSize = calculateCellSize(15); // Use same maze size as before
        const colorIndex = playerData.colorIndex || 0;
        const color = playerColors[colorIndex % playerColors.length];
        
        if (clientId === myClientId) {
            // Update my player's element
            const myPlayer = document.getElementById(`player-${clientId}`);
            if (myPlayer) {
                myPlayer.style.backgroundColor = color;
            }
        } else {
            // Create or update other player
            let otherPlayer = document.getElementById(`player-${clientId}`);
            
            if (!otherPlayer && playerData.x !== undefined && playerData.y !== undefined) {
                otherPlayer = document.createElement('div');
                otherPlayer.className = 'other-player';
                otherPlayer.id = `player-${clientId}`;
                otherPlayer.style.width = `${cellSize * 0.6}px`;
                otherPlayer.style.height = `${cellSize * 0.6}px`;
                otherPlayer.textContent = username.substring(0, 2);
                mazeContainer.appendChild(otherPlayer);
            }
            
            if (otherPlayer && playerData.x !== undefined && playerData.y !== undefined) {
                otherPlayer.style.left = `${playerData.x * cellSize + cellSize * 0.2}px`;
                otherPlayer.style.top = `${playerData.y * cellSize + cellSize * 0.2}px`;
                otherPlayer.style.backgroundColor = color;
            }
        }
    });
    
    // Remove disconnected players
    const playerElements = document.querySelectorAll('.other-player');
    playerElements.forEach(element => {
        const idParts = element.id.split('-');
        if (idParts.length > 1) {
            const clientId = idParts[1];
            if (!presence[clientId]) {
                element.remove();
            }
        }
    });
}

// Update the players list display
function updatePlayersList(peers, myClientId) {
    const playersContainer = document.getElementById('players');
    playersContainer.innerHTML = '';
    
    Object.entries(peers).forEach(([clientId, peerInfo]) => {
        const playerTag = document.createElement('div');
        playerTag.className = 'player-tag';
        playerTag.style.backgroundColor = clientId === myClientId ? '#ff5252' : '#555';
        playerTag.textContent = peerInfo.username || 'Player';
        playersContainer.appendChild(playerTag);
    });
}

// Set up chat system
function setupChat(room) {
    const chatInput = document.getElementById('chat-input');
    const sendButton = document.getElementById('send-button');
    const messagesContainer = document.getElementById('messages');
    
    // Send message function
    const sendMessage = () => {
        const message = chatInput.value.trim();
        if (message) {
            // Update room state with the new message
            const messageObj = {
                text: message,
                sender: room.clientId,
                timestamp: Date.now()
            };
            
            // Add message to room state
            room.updateRoomState({
                messages: {
                    [`msg-${Date.now()}-${room.clientId}`]: messageObj
                }
            });
            
            chatInput.value = '';
        }
    };
    
    // Event listeners
    sendButton.addEventListener('click', sendMessage);
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            sendMessage();
        }
    });
    
    // Subscribe to room state changes for messages
    room.subscribeRoomState((roomState) => {
        if (roomState.messages) {
            updateMessages(roomState.messages, room.peers, room.clientId);
        }
    });
}

// Update chat messages
function updateMessages(messages, peers, myClientId) {
    const messagesContainer = document.getElementById('messages');
    
    // Clear and rebuild messages
    messagesContainer.innerHTML = '';
    
    // Sort messages by timestamp
    const sortedMessages = Object.values(messages)
        .sort((a, b) => a.timestamp - b.timestamp);
    
    // Add messages to the container
    sortedMessages.forEach(msg => {
        if (!msg || !msg.text) return;
        
        const messageElement = document.createElement('div');
        messageElement.className = `message ${msg.sender === myClientId ? 'self' : 'other'}`;
        
        const senderElement = document.createElement('div');
        senderElement.className = 'sender';
        senderElement.textContent = msg.sender === myClientId ? 'You' : 
            (peers[msg.sender]?.username || 'Player');
        
        const textElement = document.createElement('div');
        textElement.textContent = msg.text;
        
        messageElement.appendChild(senderElement);
        messageElement.appendChild(textElement);
        messagesContainer.appendChild(messageElement);
    });
    
    // Scroll to bottom
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Set up controls
function setupControls(player, grid, size, cellSize, endPosition, room) {
    const buttons = {
        up: document.getElementById('up'),
        right: document.getElementById('right'),
        down: document.getElementById('down'),
        left: document.getElementById('left')
    };
    
    const directions = {
        up: { x: 0, y: -1, wall: 'top' },
        right: { x: 1, y: 0, wall: 'right' },
        down: { x: 0, y: 1, wall: 'bottom' },
        left: { x: -1, y: 0, wall: 'left' }
    };
    
    // Keyboard controls
    document.addEventListener('keydown', handleKeyDown);
    
    // Button controls
    for (const [key, button] of Object.entries(buttons)) {
        button.addEventListener('click', () => movePlayer(key));
    }
    
    function handleKeyDown(e) {
        const keyMap = {
            'ArrowUp': 'up',
            'ArrowRight': 'right',
            'ArrowDown': 'down',
            'ArrowLeft': 'left',
            'w': 'up',
            'd': 'right',
            's': 'down',
            'a': 'left'
        };
        
        const direction = keyMap[e.key];
        if (direction) {
            movePlayer(direction);
            e.preventDefault();
        }
    }
    
    function movePlayer(direction) {
        const dir = directions[direction];
        const newX = player.x + dir.x;
        const newY = player.y + dir.y;
        
        // Check if movement is valid
        if (newX >= 0 && newX < size && newY >= 0 && newY < size && grid[player.y][player.x].walls[dir.wall] === false) {
            player.x = newX;
            player.y = newY;
            
            // Update player position
            player.element.style.left = `${player.x * cellSize + cellSize * 0.2}px`;
            player.element.style.top = `${player.y * cellSize + cellSize * 0.2}px`;
            
            // Update player position in room presence
            room.updatePresence({
                x: player.x,
                y: player.y
            });
            
            // Check if player reached the chest
            if (player.x === endPosition.x && player.y === endPosition.y) {
                document.getElementById('treasure').classList.add('highlight');
            }
        }
    }
}

// Open chest and show video
function openChest() {
    document.getElementById('reward-container').style.display = 'flex';
    const video = document.getElementById('cake-video');
    video.play();
    
    // If we have room object available, let everyone know chest was opened
    if (window.room) {
        room.updateRoomState({
            chestOpened: true
        });
    }
}

// Subscribe to room state to show video when any player opens chest
if (window.room) {
    room.subscribeRoomState((roomState) => {
        if (roomState.chestOpened) {
            document.getElementById('reward-container').style.display = 'flex';
            const video = document.getElementById('cake-video');
            video.play();
        }
    });
}