import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const gameSource = readFileSync(
  new URL('../game.js', import.meta.url),
  'utf8'
);
const pureCodeStart = gameSource.indexOf('  const COLOR_MASK = {');
const pureCodeEnd = gameSource.indexOf(
  '  /* =========================================================================\n     8. УПРАВЛЕНИЕ',
  pureCodeStart
);

assert.notEqual(pureCodeStart, -1, 'Could not find the game logic section');
assert.notEqual(pureCodeEnd, -1, 'Could not find the end of pure game logic');

const gameLogic = new Function(
  'alert',
  `${gameSource.slice(pureCodeStart, pureCodeEnd)}
return {
  buildLevelData,
  createCell,
  findWinningStateWithinTwoMoves,
  generateVerifiedLevel,
  getGeneratedTracePhases,
  getRotationStateCount,
  inspectGeneratedState,
  traceLasers,
  verifyGeneratedCandidate
};`
)((message) => {
  throw new Error(`Generator unexpectedly showed an alert: ${message}`);
});

function cloneCells(cells) {
  return Object.fromEntries(
    Object.entries(cells).map(([key, cell]) => [key, { ...cell }])
  );
}

function assertSafeSolutionProof(level, levelNum) {
  const proof = level.verification;
  assert.ok(proof, `Level ${levelNum} has no verification result`);
  assert.equal(
    proof.minimumMovesAtLeast,
    3,
    `Level ${levelNum} has no verified three-move lower bound`
  );
  assert.ok(
    proof.safePath.length >= 3,
    `Level ${levelNum} has a safe witness shorter than three moves`
  );

  const cells = cloneCells(level.cells);
  const phases = gameLogic.getGeneratedTracePhases(cells);
  for (const [index, step] of proof.safePath.entries()) {
    const cell = cells[step.key];
    assert.ok(cell?.rotatable, `Level ${levelNum}, proof step ${index + 1}: missing rotatable cell`);
    cell.rot = (cell.rot + 1) % gameLogic.getRotationStateCount(cell);
    cell.visualRot = cell.rot;
    assert.equal(
      cell.rot,
      step.rotation,
      `Level ${levelNum}, proof step ${index + 1}: not a legal one-step rotation`
    );
    assert.equal(
      gameLogic.inspectGeneratedState(cells, level.cols, level.rows, phases).safe,
      true,
      `Level ${levelNum}, proof step ${index + 1}: an intermediate state overloads`
    );
  }

  assert.equal(
    gameLogic.inspectGeneratedState(cells, level.cols, level.rows, phases).solved,
    true,
    `Level ${levelNum}: safe proof does not reach victory`
  );
}

test('procedural campaign levels 15-100 have safe solutions of at least three moves', () => {
  for (let levelNum = 15; levelNum <= 100; levelNum++) {
    const level = gameLogic.generateVerifiedLevel(levelNum);
    assertSafeSolutionProof(level, levelNum);

    const phases = gameLogic.getGeneratedTracePhases(level.cells);
    const shortSearch = gameLogic.findWinningStateWithinTwoMoves(
      level.cells,
      level.cols,
      level.rows,
      phases
    );
    assert.equal(
      shortSearch.status,
      'clear',
      `Level ${levelNum}: a safe solution exists within zero to two moves`
    );
  }
});

test('handcrafted campaign levels 1-14 remain outside procedural verification', () => {
  for (let levelNum = 1; levelNum <= 14; levelNum++) {
    const level = gameLogic.buildLevelData('campaign', levelNum);
    assert.ok(level.cols > 0 && level.rows > 0);
    assert.ok(level.cells);
    assert.equal(level.verification, undefined);
  }
});

test('bounded solver counts a single rotation as one real move', () => {
  const cells = {
    '0,1': gameLogic.createCell('emitter', { rot: 2, rotatable: false }),
    '1,1': gameLogic.createCell('mirror', { rot: 3 }),
    '1,0': gameLogic.createCell('receiver', { rotatable: false })
  };
  const phases = [0];

  assert.deepEqual(
    gameLogic.findWinningStateWithinTwoMoves(cells, 3, 3, phases),
    { status: 'found', moves: 1, statesChecked: 2 }
  );
});

test('bounded solver counts dragging a movable device as one real move', () => {
  const cells = {
    '0,1': gameLogic.createCell('emitter', { rot: 2, rotatable: false }),
    '1,1': gameLogic.createCell('mirror', { rot: 0, movable: true }),
    '2,0': gameLogic.createCell('receiver', { rotatable: false })
  };

  const result = gameLogic.findWinningStateWithinTwoMoves(
    cells,
    3,
    3,
    [0]
  );
  assert.equal(result.status, 'found');
  assert.equal(result.moves, 1);
});

test('a candidate is rejected when the bounded search cannot finish', () => {
  const cells = {};
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      cells[`${x},${y}`] = gameLogic.createCell('wall', {
        movable: true,
        rotatable: false
      });
    }
  }

  const result = gameLogic.verifyGeneratedCandidate(cells, 7, 7, {});
  assert.equal(result.verified, false);
  assert.equal(result.reason, 'short-search-limit');
});

test('level 45 rejects its former fatal intermediate rotation', () => {
  const cells = {
    '0,2': gameLogic.createCell('emitter', {
      rot: 2,
      color: 7,
      rotatable: false
    }),
    '5,2': gameLogic.createCell('mirror', { rot: 1 }),
    '5,1': gameLogic.createCell('splitter', { rot: 1 }),
    '6,1': gameLogic.createCell('mirror', { rot: 1 }),
    '6,6': gameLogic.createCell('mirror', { rot: 3 }),
    '4,6': gameLogic.createCell('mirror', { rot: 3 }),
    '4,5': gameLogic.createCell('mirror', { rot: 3 }),
    '1,5': gameLogic.createCell('mirror', { rot: 3 }),
    '1,6': gameLogic.createCell('filter', { color: 2, rotatable: false }),
    '1,7': gameLogic.createCell('receiver', { color: 2, rotatable: false }),
    '5,0': gameLogic.createCell('receiver', { color: 7, rotatable: false }),
    '5,4': gameLogic.createCell('hazard', { rotatable: false }),
    '2,1': gameLogic.createCell('wall', { rotatable: false }),
    '7,5': gameLogic.createCell('wall', { rotatable: false }),
    '4,0': gameLogic.createCell('wall', { rotatable: false }),
    '3,3': gameLogic.createCell('wall', { rotatable: false }),
    '3,1': gameLogic.createCell('wall', { rotatable: false }),
    '5,5': gameLogic.createCell('wall', { rotatable: false }),
    '7,6': gameLogic.createCell('wall', { rotatable: false })
  };
  const solutionRotations = {
    '5,2': 0,
    '5,1': 0,
    '6,1': 2,
    '6,6': 0,
    '4,6': 2,
    '4,5': 2,
    '1,5': 0
  };
  const afterFirstTap = cloneCells(cells);
  afterFirstTap['5,2'].rot = 2;

  assert.equal(
    gameLogic.traceLasers(afterFirstTap, 8, 8).overloadHit,
    true
  );
  assert.equal(
    gameLogic.verifyGeneratedCandidate(cells, 8, 8, solutionRotations).verified,
    false
  );

  const generated = gameLogic.generateVerifiedLevel(45);
  assertSafeSolutionProof(generated, 45);
});
